import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

// Anything prefixed VITE_ ships to the browser: use a read-only, restricted token.
const ZABBIX_TOKEN = import.meta.env.VITE_ZABBIX_GUEST_TOKEN;
const API_URL = "/api_jsonrpc.php";
const HOST_ID = "10084";
const POLL_MS = 10_000;
const TIMEOUT_MS = 8_000;

const SORTERS = {
  name: (a, b) => a.name.localeCompare(b.name),
  updated: (a, b) => Number(b.lastclock) - Number(a.lastclock) || SORTERS.name (a, b),
  unsupported: (a, b) => Number(b.state) - Number(a.state) || SORTERS.name(a, b),
};

/* ---------- API ---------- */

async function zabbixCall(method, params, signal) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json-rpc",
      Authorization: `Bearer ${ZABBIX_TOKEN}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }),
    signal,
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { result, error } = await res.json();
  if (error) throw new Error(error.data || error.message);
  return result;
}

async function zabbixCall(method, params, signal) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json-rpc",
      Authorization: `Bearer ${ZABBIX_TOKEN}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", method, params, id: 1 }),
    signal,
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { result, error } = await res.json();

}

/** Polls one request at a time; a manual refresh cancels the one in flight. */
function useZabbixHost(hostId) {
  const [data, setData] = useState({ host: null, items: [], syncedAt: null });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const controllerRef = useRef(null);
  const timerRef = useRef(null);

  const load = useCallback(
    async function load(manual = false) {
      clearTimeout(timerRef.current);
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
      if (manual) setRefreshing(true);

      try {
        const [hosts, items] = await Promise.all([
          zabbixCall(
            "host.get",
            {
              hostids: [hostId],
              output: ["hostid", "name", "status"],
              selectInterfaces: ["ip", "dns", "useip", "port", "main"],
            },
            controller.signal
          ),
          zabbixCall(
            "item.get",
            {
              hostids: [hostId],
              monitored: true,
              output: ["itemid", "name", "lastvalue", "units", "lastclock", "state"],
              selectTags: ["tag", "value"],
            },
            controller.signal
          ),
        ]);
        if (controllerRef.current !== controller) return;
        if (!hosts.length) throw new Error(`Host ${hostId} not found, or the token cannot read it`);

        setData({ host: hosts[0], items, syncedAt: new Date() });
        setError(null);
      } catch (err) {
        if (controllerRef.current !== controller) return;
        setError(
          controller.signal.aborted
            ? `Zabbix did not respond within ${TIMEOUT_MS / 1000} seconds`
            : err.message
        );
      } finally {
        clearTimeout(timeout);
        if (controllerRef.current === controller) {
          setLoading(false);
          setRefreshing(false);
          timerRef.current = setTimeout(load, POLL_MS);
        }
      }
    },
    [hostId]
  );

  useEffect(() => {
    load();
    return () => {
      clearTimeout(timerRef.current);
      const controller = controllerRef.current;
      controllerRef.current = null;
      controller?.abort();
    };
  }, [load]);

  return { ...data, error, loading, refreshing, refresh: () => load(true) };
}

/* ---------- Formatting ---------- */

const round = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

function scale(num, units) {
  const prefixes = ["", "K", "M", "G", "T"];
  let i = 0;
  while (Math.abs(num) >= 1024 && i < prefixes.length - 1) {
    num /= 1024;
    i++;
  }
  return `${round(num)} ${prefixes[i]}${units}`;
}

function duration(sec) {
  if (sec < 1) return `${round(sec * 1000)} ms`;
  if (sec < 60) return `${round(sec)} s`;
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m ${Math.floor(sec % 60)}s`;
}

function formatValue({ lastvalue, units, lastclock }) {
  if (!Number(lastclock) || lastvalue === "") return "--";
  const num = Number(lastvalue);
  if (Number.isNaN(num)) return units ? `${lastvalue} ${units}` : lastvalue;

  if (units === "B" || units === "Bps") return scale(num, units);
  if (units === "s" || units === "uptime") return duration(num);
  if (units === "unixtime") return new Date(num * 1000).toLocaleString();
  if (units === "%") return `${round(num)}%`;
  // Keep tiny non-zero values visible instead of rounding them to 0
  const text = num !== 0 && Math.abs(num) < 0.01 ? num.toPrecision(2) : round(num);
  return units ? `${text} ${units}` : text;
}

const componentsOf = (item) =>
  item.tags?.filter((t) => t.tag === "component").map((t) => t.value) ?? [];

/* ---------- UI ---------- */

const FIELD =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none";

function Stat({ label, value, tone = "text-slate-900" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

const MetricCard = memo(function MetricCard({ name, lastvalue, units, lastclock, state }) {
  const unsupported = state === "1";
  const value = unsupported ? "Not supported" : formatValue({ lastvalue, units, lastclock });

  return (
    <li
      className={`flex flex-col justify-between rounded-xl border p-4 ${
        unsupported ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"
      }`}
    >
      <h2 className="line-clamp-2 text-xs font-medium text-slate-600" title={name}>
        {name}
      </h2>
      <p
        className={`mt-3 truncate text-lg font-bold tabular-nums ${
          unsupported ? "text-amber-700" : "text-indigo-600"
        }`}
        title={unsupported ? value : lastvalue}
      >
        {value}
      </p>
      <p className="mt-2 text-[11px] text-slate-500">
        {Number(lastclock)
          ? `Updated ${new Date(lastclock * 1000).toLocaleTimeString()}`
          : "No data yet"}
      </p>
    </li>
  );
});

const Notice = ({ children }) => (
  <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
    {children}
  </p>
);

export default function GuestSystem() {
  const { host, items, syncedAt, error, loading, refreshing, refresh } = useZabbixHost(HOST_ID);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const query = useDeferredValue(search.trim().toLowerCase());

  const categories = useMemo(
    () => ["all", ...[...new Set(items.flatMap(componentsOf))].sort()],
    [items]
  );
  const activeCategory = categories.includes(category) ? category : "all";

  const visible = useMemo(
    () =>
      items
        .filter(
          (item) =>
            item.name.toLowerCase().includes(query) &&
            (activeCategory === "all" || componentsOf(item).includes(activeCategory))
        )
        .sort(SORTERS[sortBy]),
    [items, query, activeCategory, sortBy]
  );

  const unsupported = items.filter((i) => i.state === "1").length;
  const iface = host?.interfaces?.find((i) => i.main === "1") ?? host?.interfaces?.[0];
  const address = iface ? `${iface.useip === "1" ? iface.ip : iface.dns}:${iface.port}` : null;
  const enabled = host?.status === "0";

  return (
    <main className="min-h-screen bg-slate-50 p-6 text-slate-900 sm:p-10">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Alok-Local-Zabbix Full System Monitor
            </h1>
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-500">
              <span>{host ? `${host.name}${address ? ` (${address})` : ""}` : "Host unavailable"}</span>
              {host && (
                <span className={enabled ? "text-emerald-600" : "text-red-600"}>
                  {enabled ? "Monitored" : "Disabled"}
                </span>
              )}
              <span>Last synced: {syncedAt?.toLocaleTimeString() ?? "--"}</span>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              aria-label="Search metrics"
              placeholder="Search metrics"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${FIELD} w-56`}
            />
            <select
              aria-label="Sort metrics"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className={FIELD}
            >
              <option value="name">Sort: name</option>
              <option value="updated">Sort: recently updated</option>
              <option value="unsupported">Sort: unsupported first</option>
            </select>
            <button
              type="button"
              onClick={refresh}
              disabled={refreshing}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:bg-indigo-400"
            >
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </header>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}.{syncedAt && " Showing the last data received."}
          </p>
        )}

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Total metrics" value={items.length} />
          <Stat label="Showing" value={visible.length} tone="text-indigo-600" />
          <Stat label="Supported" value={items.length - unsupported} tone="text-emerald-700" />
          <Stat label="Not supported" value={unsupported} tone="text-amber-700" />
        </dl>

        <nav aria-label="Categories" className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={activeCategory === cat}
              onClick={() => setCategory(cat)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize ${
                activeCategory === cat
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"
              }`}
            >
              {cat}
            </button>
          ))}
        </nav>

        {loading ? (
          <Notice>Loading Zabbix metrics...</Notice>
        ) : visible.length === 0 ? (
          <Notice>
            {items.length ? "No metrics match your search or category." : "No metrics to show."}
          </Notice>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visible.map(({ itemid, tags, ...item }) => (
              <MetricCard key={itemid} {...item} />
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}