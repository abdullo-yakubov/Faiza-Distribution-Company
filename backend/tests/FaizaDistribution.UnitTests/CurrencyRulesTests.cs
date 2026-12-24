using FaizaDistribution.Application;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>
/// Тесты для защиты диплома: перевод денег между счетами в разных валютах (CurrencyRules).
/// Пример из жизни: со счёта в сомони переводят деньги на долларовый счёт по курсу банка.
/// </summary>
public class CurrencyRulesTests
{
    // Тест 1. Сумма зачисления = сумма × курс, округлённая до двух знаков (до дирамов/центов).
    [Fact]
    public void Transfer_between_currencies_is_converted_by_rate_and_rounded_to_two_decimals()
    {
        // Arrange (подготовка): 1000 единиц по курсу 10.9567
        var amount = 1000m;
        var rate = 10.9567m;

        // Act (действие): система считает сумму зачисления, сумму получателя не задаём
        var (target, error) = CurrencyRules.TargetAmount(sameCurrency: false, amount, targetAmount: null, rate);

        // Assert (проверка): 1000 × 10.9567 = 10956.70, ошибки нет
        Assert.Null(error);
        Assert.Equal(10956.70m, target);

        // Ровно «пять в третьем знаке» округляется от нуля: 2.345 → 2.35
        Assert.Equal(2.35m, CurrencyRules.Convert(1m, 2.345m));
    }

    // Тест 2. Перевод между разными валютами без курса или с неверной суммой не проходит.
    [Fact]
    public void Transfer_between_currencies_is_rejected_without_rate_or_with_wrong_target_amount()
    {
        // Курс не указан: перевести «один к одному» между валютами нельзя
        var withoutRate = CurrencyRules.TargetAmount(sameCurrency: false, amount: 100m, targetAmount: null, rate: null);
        Assert.Null(withoutRate.Target);
        Assert.Contains("укажите курс", withoutRate.Error);

        // Курс 10.95, значит должно прийти 1095.00, а кассир ввёл 900: система замечает расхождение
        var wrongTarget = CurrencyRules.TargetAmount(sameCurrency: false, amount: 100m, targetAmount: 900m, rate: 10.95m);
        Assert.Null(wrongTarget.Target);
        Assert.Contains("не совпадает", wrongTarget.Error);
    }
}
