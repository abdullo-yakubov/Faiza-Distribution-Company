using System.Globalization;
using System.Text.RegularExpressions;

namespace FaizaDistribution.Application;

/// <summary>Проведённый документ с номером из счётчика кассы (ПКО/РКО, в том числе сторно и стороны переводов).</summary>
public sealed record NumberedDocument(long Id, string DocumentNumber, DateOnly Date, bool IsReversal, bool Reversed, long? TransferId);

/// <summary>Строка сверки: номер, его состояние, пояснение и документы с этим номером.</summary>
public sealed record NumberingEntry(long Number, string State, string Explanation, IReadOnlyList<long> DocumentIds, IReadOnlyList<string> DocumentNumbers);

/// <summary>
/// Итог сверки одной последовательности (касса, вид, год). Consistent — номера 1..CounterLast выданы ровно по одному разу.
/// States — сколько номеров в каждом состоянии (posted, reversal, reversed, transfer).
/// </summary>
public sealed record NumberingReport(string Type, int Year, long CounterLast, int Issued, long Gaps, int Duplicates, int BeyondCounter, int Unparsed,
    bool Consistent, IReadOnlyDictionary<string, int> States, IReadOnlyList<NumberingEntry> Anomalies);

/// <summary>
/// Сверка нумерации ПКО/РКО (V11, F-005). Номер выдаётся счётчиком DocumentSequences только при проведении, в той же
/// Serializable-транзакции, что и документ, после блокировки строки кассы; откат транзакции возвращает счётчик. Поэтому
/// черновики номера не получают, сторно получает собственный номер, а пропуск или дубль — признак вмешательства вне приложения.
/// </summary>
public static partial class DocumentNumberingRules
{
    public const string Posted = "posted", Reversal = "reversal", Reversed = "reversed", Transfer = "transfer";
    public const string Missing = "missing", Duplicate = "duplicate", BeyondCounter = "beyond_counter", Unparsed = "unparsed";
    public const int MaxListedGaps = 500;

    [GeneratedRegex(@"-(\d{4})-(\d+)$", RegexOptions.CultureInvariant)]
    private static partial Regex Tail();

    /// <summary>Порядковый номер из «ПКО-КОД-2026-000012» или «ПЕРЕВОД-РКО-КОД-2026-000003»; null, если год не совпал или формат иной.</summary>
    public static long? SequenceNumber(string documentNumber, int year)
    {
        var match = Tail().Match(documentNumber ?? "");
        if (!match.Success || match.Groups[1].Value != year.ToString("D4", CultureInfo.InvariantCulture)) return null;
        return long.TryParse(match.Groups[2].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var n) && n > 0 ? n : null;
    }

    public static string StateOf(NumberedDocument d) => d.IsReversal ? Reversal : d.Reversed ? Reversed : d.TransferId is not null ? Transfer : Posted;

    public static string Explain(string state) => state switch
    {
        Posted => "Проведённый документ.",
        Reversal => "Документ сторно: исправление получает собственный номер.",
        Reversed => "Проведённый документ, позднее отменённый сторно; номер сохраняется.",
        Transfer => "Сторона межкассового перевода.",
        Missing => "Номер выдан счётчиком, но документа нет: проверьте журнал аудита и резервные копии.",
        Duplicate => "Один номер присвоен нескольким документам.",
        BeyondCounter => "Номер больше значения счётчика: счётчик изменён вне приложения.",
        Unparsed => "Номер не соответствует формату или году последовательности.",
        _ => state
    };

    public static NumberingReport Reconcile(string type, int year, long counterLast, IEnumerable<NumberedDocument> documents)
    {
        var anomalies = new List<NumberingEntry>();
        var byNumber = new Dictionary<long, List<NumberedDocument>>();
        var unparsed = 0;
        foreach (var d in documents)
        {
            if (SequenceNumber(d.DocumentNumber, year) is not { } n)
            {
                unparsed++;
                anomalies.Add(new(0, Unparsed, Explain(Unparsed), [d.Id], [d.DocumentNumber]));
                continue;
            }
            if (!byNumber.TryGetValue(n, out var list)) byNumber[n] = list = [];
            list.Add(d);
        }
        var states = new Dictionary<string, int> { [Posted] = 0, [Reversal] = 0, [Reversed] = 0, [Transfer] = 0 };
        int duplicates = 0, beyond = 0;
        long gaps = 0, previous = 0;
        var last = Math.Max(counterLast, byNumber.Count == 0 ? 0 : byNumber.Keys.Max());
        // Пропуски считаются по промежуткам между выданными номерами, а перечисляются не более MaxListedGaps штук:
        // испорченный счётчик (например, 10^9) не должен приводить к перебору всех номеров.
        foreach (var n in byNumber.Keys.Order().Append(last + 1))
        {
            for (var missing = previous + 1; missing < n; missing++)
            {
                if (gaps >= MaxListedGaps) { gaps += n - missing; break; }
                gaps++;
                anomalies.Add(new(missing, Missing, Explain(Missing), [], []));
            }
            previous = n;
            if (!byNumber.TryGetValue(n, out var list)) continue;
            foreach (var d in list) states[StateOf(d)]++;
            if (list.Count > 1)
            {
                duplicates++;
                anomalies.Add(new(n, Duplicate, Explain(Duplicate), list.Select(x => x.Id).ToList(), list.Select(x => x.DocumentNumber).ToList()));
            }
            if (n > counterLast)
            {
                beyond++;
                anomalies.Add(new(n, BeyondCounter, Explain(BeyondCounter), list.Select(x => x.Id).ToList(), list.Select(x => x.DocumentNumber).ToList()));
            }
        }
        anomalies.Sort((a, b) => a.Number.CompareTo(b.Number));
        return new NumberingReport(type, year, counterLast, byNumber.Values.Sum(x => x.Count), gaps, duplicates, beyond, unparsed,
            gaps == 0 && duplicates == 0 && beyond == 0 && unparsed == 0, states, anomalies);
    }
}
