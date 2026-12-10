namespace FaizaDistribution.Application;

/// <summary>
/// Сжатое состояние журнала кассы относительно даты проведения (F-025): вместо всех проведённых строк
/// проведение получает одну строку агрегатов. Running — нарастающий итог движений (без начального остатка)
/// в порядке (Date, PostingSeq). MinRunning* = null, если строк в соответствующей части журнала нет.
/// </summary>
/// <param name="MaxSeq">Максимальный PostingSeq кассы (0, если проведённых строк нет).</param>
/// <param name="DeltaThroughDate">Сумма движений с датой не позже даты проведения.</param>
/// <param name="MinRunningThroughDate">Минимум нарастающего итога по строкам с датой не позже даты проведения.</param>
/// <param name="MinRunningAfterDate">Минимум нарастающего итога по строкам с датой позже даты проведения.</param>
public sealed record PostingWindow(long MaxSeq, decimal DeltaThroughDate, decimal? MinRunningThroughDate, decimal? MinRunningAfterDate);
