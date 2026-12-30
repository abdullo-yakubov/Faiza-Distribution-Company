using FaizaDistribution.Domain;
namespace FaizaDistribution.Application;
public static class BalanceRules
{
    public static decimal BalanceAt(decimal opening, IEnumerable<PostingItem> ledger, DateOnly date) =>
        opening + ledger.Where(x=>x.Date<=date).OrderBy(x=>x.Date).ThenBy(x=>x.PostingSeq).Sum(x=>Money.Signed(x.Type,x.Amount));
    public static bool CanPost(decimal opening, IEnumerable<PostingItem> ledger, PostingItem candidate)
    {
        foreach(var row in ledger.Append(candidate).OrderBy(x=>x.Date).ThenBy(x=>x.PostingSeq))
        {
            opening+=Money.Signed(row.Type,row.Amount);
            if(opening<0)return false;
        }
        return true;
    }

    /// <summary>
    /// Эталонный расчёт <see cref="PostingWindow"/> в памяти. В рабочем коде то же окно считает SQL
    /// (<c>IBalanceService.PostingWindowAsync</c>); метод нужен тестам эквивалентности.
    /// </summary>
    public static PostingWindow Window(IEnumerable<PostingItem> ledger, DateOnly date)
    {
        long? max=null; decimal running=0, delta=0; decimal? before=null, after=null;
        foreach(var row in ledger.OrderBy(x=>x.Date).ThenBy(x=>x.PostingSeq))
        {
            var signed=Money.Signed(row.Type,row.Amount);
            running+=signed;
            if(row.PostingSeq is { } seq && (max is null || seq>max))max=seq;
            if(row.Date<=date){delta+=signed;before=before is null?running:Math.Min(before.Value,running);}
            else after=after is null?running:Math.Min(after.Value,running);
        }
        return new(max??0,delta,before,after);
    }

    /// <summary>
    /// То же правило, что <see cref="CanPost(decimal, IEnumerable{PostingItem}, PostingItem)"/>, по агрегатам окна:
    /// нарастающий остаток не уходит в минус ни до, ни после вставки кандидата. Кандидат ставится в конец своей даты
    /// (его PostingSeq = MaxSeq + 1), поэтому строки «не позже даты» идут до него, а строки «после даты» — после.
    /// </summary>
    public static bool CanPost(decimal opening, PostingWindow window, PostingItem candidate)
    {
        var signed=Money.Signed(candidate.Type,candidate.Amount);
        if(window.MinRunningThroughDate is { } before && opening+before<0)return false;
        if(opening+window.DeltaThroughDate+signed<0)return false;
        if(window.MinRunningAfterDate is { } after && opening+after+signed<0)return false;
        return true;
    }
}

/// <summary>Почему документ нельзя провести по остатку кассы.</summary>
public enum PostingViolation { None, Invalid, NegativeBalance, LimitExceeded }

public static class ShiftRules
{
    public static bool CanPost(decimal currentBalance, decimal? limit, decimal amount, string type) =>
        Check(currentBalance, limit, amount, type) == PostingViolation.None;

    /// <summary>Отрицательный остаток проверяется раньше лимита: это разные отказы с разными действиями кассира.</summary>
    public static PostingViolation Check(decimal currentBalance, decimal? limit, decimal amount, string type)
    {
        if (amount <= 0 || type is not ("income" or "expense")) return PostingViolation.Invalid;
        var next = type == "income" ? currentBalance + amount : currentBalance - amount;
        if (next < 0) return PostingViolation.NegativeBalance;
        return limit.HasValue && next > limit.Value ? PostingViolation.LimitExceeded : PostingViolation.None;
    }

    public static bool CanClose(string status, decimal expected, decimal actual) =>
        status == "open" && expected >= 0 && actual >= 0;

    public static decimal ClosingDifference(decimal expected, decimal actual) => actual - expected;

    public static bool CanOpenOnDate(DateOnly requestedDate, DateOnly? latestExistingDate) =>
        !latestExistingDate.HasValue || requestedDate >= latestExistingDate.Value;

    public static bool IsDateInClosedPeriod(DateOnly date, IEnumerable<(DateOnly Start, DateOnly End)> closedPeriods) =>
        closedPeriods.Any(period => date >= period.Start && date <= period.End);
}
