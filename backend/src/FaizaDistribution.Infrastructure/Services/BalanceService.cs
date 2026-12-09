using FaizaDistribution.Application;
using FaizaDistribution.Domain;
using Microsoft.EntityFrameworkCore;

namespace FaizaDistribution.Infrastructure;

public sealed class BalanceService(CashDb db) : IBalanceService
{
    public async Task<decimal> AtAsync(long cashboxId, DateOnly date, CancellationToken ct = default)
    {
        if (!await db.Cashboxes.AnyAsync(x => x.Id == cashboxId, ct)) throw new KeyNotFoundException("Касса не найдена.");
        return (await AtAsync([cashboxId], date, ct))[cashboxId];
    }

    public async Task<IReadOnlyDictionary<long, decimal>> AtAsync(IReadOnlyCollection<long> cashboxIds, DateOnly date, CancellationToken ct = default)
    {
        var ids = cashboxIds.Distinct().ToArray();
        var openings = await db.Openings.AsNoTracking().Where(x => ids.Contains(x.CashboxId) && x.Date <= date)
            .ToDictionaryAsync(x => x.CashboxId, x => x.Amount, ct);
        var moves = await Posted(ids).Where(x => x.Date <= date).GroupBy(x => x.CashboxId)
            .Select(g => new { g.Key, Delta = g.Sum(x => x.Type == "income" ? x.Amount : -x.Amount) })
            .ToDictionaryAsync(x => x.Key, x => x.Delta, ct);
        return ids.ToDictionary(id => id, id => openings.GetValueOrDefault(id) + moves.GetValueOrDefault(id));
    }

    public async Task<decimal> StartOfDayAsync(long cashboxId, DateOnly date, CancellationToken ct = default) =>
        (await PeriodAsync([cashboxId], date, date, ct)).Opening;

    public async Task<PeriodBalance> PeriodAsync(IReadOnlyCollection<long> cashboxIds, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        var ids = cashboxIds.Distinct().ToArray();
        var openings = await db.Openings.AsNoTracking().Where(x => ids.Contains(x.CashboxId) && x.Date <= to)
            .OrderBy(x => x.Date).ThenBy(x => x.CashboxId)
            .Select(x => new BalanceActivation(x.CashboxId, x.Date, x.Amount)).ToListAsync(ct);
        var moves = await Posted(ids).Where(x => x.Date <= to).GroupBy(_ => 1).Select(g => new
        {
            Before = g.Sum(x => x.Date < from ? (x.Type == "income" ? x.Amount : -x.Amount) : 0m),
            Income = g.Sum(x => x.Date >= from && x.Type == "income" ? x.Amount : 0m),
            Expense = g.Sum(x => x.Date >= from && x.Type == "expense" ? x.Amount : 0m)
        }).SingleOrDefaultAsync(ct);
        return new(openings.Where(x => x.Date <= from).Sum(x => x.Amount) + (moves?.Before ?? 0m),
            openings.Where(x => x.Date > from).ToList(), moves?.Income ?? 0m, moves?.Expense ?? 0m);
    }

    public async Task<IReadOnlyList<DailyBalance>> TrendAsync(IReadOnlyCollection<long> cashboxIds, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        var ids = cashboxIds.Distinct().ToArray();
        var period = await PeriodAsync(ids, from, to, ct);
        var activations = period.Activations.GroupBy(x => x.Date).ToDictionary(x => x.Key, x => x.Sum(y => y.Amount));
        var moves = await Posted(ids).Where(x => x.Date >= from && x.Date <= to).GroupBy(x => x.Date)
            .Select(g => new { g.Key, Delta = g.Sum(x => x.Type == "income" ? x.Amount : -x.Amount) })
            .ToDictionaryAsync(x => x.Key, x => x.Delta, ct);
        var balance = period.Opening;
        var result = new List<DailyBalance>(to.DayNumber - from.DayNumber + 1);
        for (var day = from.DayNumber; day <= to.DayNumber; day++)
        {
            var date = DateOnly.FromDayNumber(day);
            balance += activations.GetValueOrDefault(date) + moves.GetValueOrDefault(date);
            result.Add(new(date, balance));
        }
        return result;
    }

    public async Task<IReadOnlyDictionary<long, decimal>> AfterOperationsAsync(long cashboxId, DateOnly from, DateOnly to,
        IReadOnlyCollection<long> operationIds, CancellationToken ct = default)
    {
        var ids = operationIds.Distinct().ToArray();
        if (ids.Length == 0) return new Dictionary<long, decimal>();

        var requested = await db.Operations.AsNoTracking()
            .Where(x => ids.Contains(x.Id) && x.CashboxId == cashboxId && x.Status == "posted" && x.Date >= from && x.Date <= to)
            .Select(x => new { x.Id, x.Date })
            .ToListAsync(ct);
        if (requested.Count == 0) return new Dictionary<long, decimal>();

        var days = requested.Select(x => x.Date).Distinct().ToArray();
        var requestedIds = requested.Select(x => x.Id).ToHashSet();
        var period = await PeriodAsync([cashboxId], from, to, ct);
        var trend = await TrendAsync([cashboxId], from, to, ct);
        var trendByDate = trend.ToDictionary(x => x.Date, x => x.Balance);
        var activations = period.Activations.GroupBy(x => x.Date).ToDictionary(x => x.Key, x => x.Sum(y => y.Amount));
        var rowsByDate = await Posted([cashboxId]).Where(x => days.Contains(x.Date))
            .OrderBy(x => x.Date).ThenBy(x => x.PostingSeq).ThenBy(x => x.Id)
            .Select(x => new { x.Id, x.Date, x.Type, x.Amount })
            .ToListAsync(ct);

        var result = new Dictionary<long, decimal>(requested.Count);
        foreach (var day in days)
        {
            var balance = day == from ? period.Opening : trendByDate[day.AddDays(-1)];
            if (day > from) balance += activations.GetValueOrDefault(day);
            foreach (var row in rowsByDate.Where(x => x.Date == day))
            {
                balance += Money.Signed(row.Type, row.Amount);
                if (requestedIds.Contains(row.Id)) result[row.Id] = balance;
            }
        }
        return result;
    }

    /// <summary>
    /// SQL окна проведения. Знак движения — как в остальных методах сервиса (income: +, иначе −; CK_Type допускает только
    /// income/expense). Порядок нарастающего итога совпадает с <see cref="BalanceRules.CanPost(decimal, IEnumerable{PostingItem}, PostingItem)"/>:
    /// Date, затем PostingSeq (NULL первыми, как в LINQ), Id — только для детерминизма. Читается тот же набор строк
    /// (CashboxId + Status='posted'), что и раньше, поэтому предикатные блокировки Serializable не меняются.
    /// </summary>
    public const string PostingWindowSql = """
        SELECT COALESCE(MAX(r."PostingSeq"), 0)::bigint AS "MaxSeq",
               COALESCE(SUM(r."Delta") FILTER (WHERE r."Date" <= @date), 0)::numeric AS "DeltaThroughDate",
               MIN(r."Running") FILTER (WHERE r."Date" <= @date) AS "MinRunningThroughDate",
               MIN(r."Running") FILTER (WHERE r."Date" > @date) AS "MinRunningAfterDate"
        FROM (
            SELECT o."Date", o."PostingSeq", o."Delta",
                   SUM(o."Delta") OVER (ORDER BY o."Date", o."PostingSeq" NULLS FIRST, o."Id"
                                        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS "Running"
            FROM (
                SELECT "Id", "Date", "PostingSeq", CASE WHEN "Type" = 'income' THEN "Amount" ELSE -"Amount" END AS "Delta"
                FROM "Operations"
                WHERE "CashboxId" = @cashboxId AND "Status" = 'posted'
            ) o
        ) r
        """;

    public async Task<PostingWindow> PostingWindowAsync(long cashboxId, DateOnly date, CancellationToken ct = default)
    {
        var rows = await db.Database.SqlQueryRaw<PostingWindowRow>(PostingWindowSql,
                new Npgsql.NpgsqlParameter("cashboxId", cashboxId),
                new Npgsql.NpgsqlParameter("date", NpgsqlTypes.NpgsqlDbType.Date) { Value = date })
            .ToListAsync(ct);
        var row = rows.Single();
        return new PostingWindow(row.MaxSeq, row.DeltaThroughDate, row.MinRunningThroughDate, row.MinRunningAfterDate);
    }

    private sealed class PostingWindowRow
    {
        public long MaxSeq { get; set; }
        public decimal DeltaThroughDate { get; set; }
        public decimal? MinRunningThroughDate { get; set; }
        public decimal? MinRunningAfterDate { get; set; }
    }

    private IQueryable<CashOperation> Posted(long[] ids) =>
        db.Operations.AsNoTracking().Where(x => ids.Contains(x.CashboxId) && x.Status == "posted");
}
