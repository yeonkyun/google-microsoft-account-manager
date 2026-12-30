package com.example.orbit.billing;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.function.Supplier;

import com.example.orbit.shared.ApiProblem;
import com.example.orbit.subscription.PlanCatalog;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;

public record Quote(@NotBlank String subscriptionId, @NotBlank String name, @NotBlank String start, @NotBlank String end,
                    Object months, @NotBlank String firstEnd, @NotBlank String cycleStart, @NotBlank String basis,
                    Object days, Object monthlyWon, Object base, Object deduction, Object amount) {
    public Quote {
        if (days instanceof Integer i) days = i.longValue();
        if (monthlyWon instanceof Integer i) monthlyWon = i.longValue();
        if (base instanceof Integer i) base = i.longValue();
        if (deduction instanceof Integer i) deduction = i.longValue();
        if (amount instanceof Integer i) amount = i.longValue();
    }

    public static long total(List<Quote> lines) {
        var ids = new HashSet<String>();
        long total = 0;
        for (var line : lines) {
            if (!ids.add(line.subscriptionId) || !line.start.equals(lines.getFirst().start)
                    || !(line.months instanceof Integer count) || count < 1 || count > 12
                    || !PlanCatalog.safeInteger(line.days) || !PlanCatalog.safeInteger(line.monthlyWon)
                    || !PlanCatalog.safeInteger(line.base) || !PlanCatalog.safeInteger(line.deduction)
                    || !PlanCatalog.safeInteger(line.amount)) throw invalid();
            total += ((Number) line.amount).longValue();
            if (!PlanCatalog.safeInteger(total)) throw invalid();
            date(line.start);
            date(line.end);
            date(line.cycleStart);
            date(line.firstEnd);
            if (!line.basis.equals("full")) date(line.basis);
        }
        return total;
    }

    static LocalDate date(String value) {
        return date(value, Quote::invalid);
    }

    public static LocalDate date(String value, Supplier<ApiProblem> invalid) {
        if (value == null || value.length() != 10) throw invalid.get();
        try {
            var date = LocalDate.parse(value);
            if (date.getYear() < 1000) throw invalid.get();
            return date;
        } catch (DateTimeParseException error) {
            throw invalid.get();
        }
    }

    static Quote calculate(Quote request, String name, long monthly, LocalDate start, LocalDate anchor, LocalDate limit) {
        var date = date(request.start);
        if (date.isBefore(start) || limit == null) return null;
        var period = cycle(start, anchor, date);
        var firstEnd = period.end(1);
        var count = (int) request.months;
        var end = period.end(count);
        if (end.isAfter(limit)) return null;
        long days = 0;
        if (!request.basis.equals("full")) {
            var basis = date(request.basis);
            if (basis.isBefore(period.start()) || basis.isAfter(firstEnd)) return null;
            days = ChronoUnit.DAYS.between(period.start(), basis);
        }
        long base = monthly * count;
        if (!PlanCatalog.safeInteger(base)) return null;
        long amount = prorated(monthly, count, days);
        return new Quote(request.subscriptionId, name, request.start, end.toString(), count, firstEnd.toString(),
                period.start().toString(), request.basis, days, monthly, base, base - amount, amount);
    }

    static long prorated(long monthly, int months, long days) {
        return BigDecimal.valueOf(monthly).multiply(BigDecimal.valueOf(30L * months - Math.min(30, days)))
                .divide(BigDecimal.valueOf(30), 0, RoundingMode.HALF_UP).longValueExact();
    }

    // 말일 보정이 필요한 달에도 다음 경계는 원래 기준일에서 구한다.
    public record Cycle(LocalDate anchor, long index, LocalDate next, long gap, int step) {
        public LocalDate start() {
            return anchor.plusMonths(index * step);
        }

        public LocalDate end(int periods) {
            long n = index + periods;
            return (next != null && n >= gap ? next.plusMonths((n - gap) * step) : anchor.plusMonths(n * step)).minusDays(1);
        }
    }

    static Cycle cycle(LocalDate start, LocalDate next, LocalDate date) {
        return cycle(start, next, date, 1);
    }

    public static Cycle cycle(LocalDate start, LocalDate next, LocalDate date, int step) {
        var anchor = date.isBefore(next) ? start : next;
        long index = ChronoUnit.MONTHS.between(YearMonth.from(anchor), YearMonth.from(date)) / step;
        if (anchor.plusMonths(index * step).isAfter(date)) index--;
        if (!date.isBefore(next)) return new Cycle(anchor, index, null, 0, step);
        long months = ChronoUnit.MONTHS.between(YearMonth.from(start), YearMonth.from(next));
        long gap = Math.max(1, (months + step / 2) / step);
        return new Cycle(anchor, Math.min(index, gap - 1), next, gap, step);
    }

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_LINES", "구독, 이용 기간, 차감 기준일과 금액을 확인하세요.");
    }
}
