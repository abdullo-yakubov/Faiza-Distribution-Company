using FaizaDistribution.Application;
using Xunit;

namespace FaizaDistribution.UnitTests;

/// <summary>
/// Тест для защиты диплома: загрузка банковской выписки из CSV (StatementParser).
/// Пример из жизни: бухгалтер выгружает выписку из банка в Excel/CSV и загружает её в систему.
/// </summary>
public class StatementParserTests
{
    // Тест 5. Выписка разбирается в поступления и списания, а ошибочная строка не теряется, а показывается с номером.
    [Fact]
    public void Csv_statement_is_parsed_into_income_and_expense_and_bad_rows_are_reported()
    {
        // Arrange: выписка в «русском» формате — разделитель «;», запятая в дробной части, пробел в тысячах
        var csv = "Дата;Сумма;Назначение\n" +
                  "01.12.2026;1 500,50;Оплата от магазина\n" +   // плюс — поступление
                  "02.12.2026;-200;Аренда склада\n" +            // минус — списание
                  "31.13.2026;100;Ошибочная дата\n";             // 13-го месяца не бывает

        // Act: делим текст на ячейки и разбираем строки
        var (rows, errors) = StatementParser.Parse(StatementParser.SplitCsv(csv));

        // Assert: две правильные строки
        Assert.Equal(2, rows.Count);
        Assert.Equal("income", rows[0].Type);
        Assert.Equal(1500.50m, rows[0].Amount);
        Assert.Equal(new DateOnly(2026, 12, 1), rows[0].Date);
        Assert.Equal("Оплата от магазина", rows[0].Description);
        Assert.Equal("expense", rows[1].Type);
        Assert.Equal(200m, rows[1].Amount); // сумма хранится без минуса, направление — в Type

        // и одна ошибка в 4-й строке файла (1-я строка — заголовок)
        var error = Assert.Single(errors);
        Assert.Equal(4, error.LineNumber);
        Assert.Equal("Некорректная дата.", error.Message);
    }
}
