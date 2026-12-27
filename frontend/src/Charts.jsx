import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { money } from "./api";
export const levels = ["high", "medium", "low"];
export function Bars({ rows, compare = false }) {
  return (
    <ResponsiveContainer width="100%" height={238}>
      <BarChart data={rows} margin={{ left: 0, top: 18, right: 12, bottom: 6 }}>
        <CartesianGrid
          strokeDasharray="3 4"
          vertical={false}
          stroke="#a2b6c34d"
        />
        <XAxis
          dataKey="name"
          tickFormatter={(x) => (x.length > 15 ? x.slice(0, 13) + "…" : x)}
          tickLine={false}
          axisLine={false}
        />
        <YAxis tickLine={false} axisLine={false} />
        <Tooltip formatter={money} />
        {compare && <Legend />}
        <Bar
          isAnimationActive={false}
          maxBarSize={65}
          dataKey={compare ? "Hospital" : "Amount"}
          fill="#244b83"
          radius={[5, 5, 0, 0]}
        />
        {compare && (
          <Bar
            isAnimationActive={false}
            maxBarSize={65}
            dataKey="Benchmark"
            fill="#10988c"
            radius={[5, 5, 0, 0]}
          />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}
export default function Charts({ audit: a }) {
  const risk = levels.map((name, i) => ({
    name: name + " risk",
    value: a.findings.filter((f) => f.risk === name).length,
    color: ["#cf454e", "#df910f", "#0e9587"][i],
  }));
  const prices = a.items
    .filter((i) => i.reference)
    .map((i) => ({
      name: i.name,
      Hospital: i.rate,
      Benchmark: i.reference.price,
    }));
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          "Total bill",
          "Items analyzed",
          "Total flagged",
          "High risk",
          "Medium risk",
          "Low risk",
        ].map((label, i) => (
          <article className="kpi" key={label}>
            <small>{label}</small>
            <strong>
              {
                [
                  money(a.header.total),
                  a.items.length,
                  a.findings.length,
                  ...risk.map((r) => r.value),
                ][i]
              }
            </strong>
          </article>
        ))}
      </div>
      <div className="cols">
        <article>
          <h3>Risk distribution</h3>
          {a.findings.length ? (
            <ResponsiveContainer width="100%" height={238}>
              <PieChart>
                <Pie
                  isAnimationActive={false}
                  data={risk}
                  innerRadius={50}
                  outerRadius={85}
                  dataKey="value"
                  paddingAngle={2}
                >
                  {risk.map((r) => (
                    <Cell key={r.name} fill={r.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p>No flags from completed checks.</p>
          )}
        </article>
        <article>
          <h3>Category breakdown · INR</h3>
          <Bars
            rows={Object.entries(a.summary.categories).map(
              ([name, Amount]) => ({ name, Amount }),
            )}
          />
        </article>
      </div>
      {prices.length > 0 && (
        <article>
          <div className="row">
            <h3>Hospital charge vs. reference · per unit</h3>
            <small>
              Indicative difference {money(a.summary.indicative)} · no
              guaranteed refund
            </small>
          </div>
          <Bars rows={prices} compare />
        </article>
      )}
      <small>
        {a.summary.unpriced} lines without comparable prices. Missing benchmarks
        are excluded from risk counts.
      </small>
    </>
  );
}
