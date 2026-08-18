import type {
  DaySpend,
  EmployeeHours,
  IssueSpendBar,
} from "@/lib/services/report.service";
import { formatMinutes, formatWorkDate } from "../format";

/*
 * Server-rendered accessible fallbacks for the charts: the same figures as a
 * plain table, placed in an sr-only container by ChartFrame. Amounts are the
 * pre-formatted display strings from the reporting service — no arithmetic
 * happens here.
 */

export function SpendPerDayTable({ data }: { data: DaySpend[] }) {
  return (
    <table>
      <caption>Spend per day</caption>
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th scope="col">Amount</th>
          <th scope="col">Hours</th>
          <th scope="col">People who worked</th>
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.date}>
            <th scope="row">{formatWorkDate(d.date)}</th>
            <td>{d.display}</td>
            <td>{formatMinutes(d.minutes)}</td>
            <td>{d.people}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SpendPerIssueTable({ data }: { data: IssueSpendBar[] }) {
  return (
    <table>
      <caption>Spend per GitHub issue</caption>
      <thead>
        <tr>
          <th scope="col">Item</th>
          <th scope="col">Amount</th>
        </tr>
      </thead>
      <tbody>
        {data.map((b) => (
          <tr key={b.key}>
            <th scope="row">{b.label}</th>
            <td>{b.display}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function HoursPerEmployeeTable({ data }: { data: EmployeeHours[] }) {
  return (
    <table>
      <caption>Hours per employee</caption>
      <thead>
        <tr>
          <th scope="col">Employee</th>
          <th scope="col">Regular</th>
          <th scope="col">Overtime</th>
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {data.map((e) => (
          <tr key={e.userId}>
            <th scope="row">{e.name}</th>
            <td>{formatMinutes(e.regularMinutes)}</td>
            <td>{formatMinutes(e.overtimeMinutes)}</td>
            <td>{formatMinutes(e.totalMinutes)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
