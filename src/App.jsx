import { useEffect, useState } from "react";

const ADMIN_TOKEN = import.meta.env.VITE_ZABBIX_ADMIN_TOKEN;
const GUEST_TOKEN = import.meta.env.VITE_ZABBIX_GUEST_TOKEN;

async function zabbixCall(method, params, token) {
  const res = await fetch("/api_jsonrpc.php", {
    method: "POST",
    headers: {
      "Content-Type": "application/json-rpc",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      method,
      params,
      id: 1,
    }),
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.data || data.error.message);
  return data.result;
}

function formatValue(value, units) {
  if (value === undefined || value === null || value === "") return "--";
  const num = Number(value);

  if (units === "B" && !Number.isNaN(num)) {
    if (num >= 1024 ** 3) return `${(num / 1024 ** 3).toFixed(2)} GB`;
    if (num >= 1024 ** 2) return `${(num / 1024 ** 2).toFixed(2)} MB`;
    if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`;
    return `${num} B`;
  }

  if (units === "s" && !Number.isNaN(num) && num >= 60) {
    const mins = Math.floor(num / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs >= 24) return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    return `${mins}m ${Math.floor(num % 60)}s`;
  }

  if (!Number.isNaN(num) && String(value).includes(".")) {
    return `${num.toFixed(2)}${units ? ` ${units}` : ""}`;
  }

  const str = String(value);
  if (str.length > 40) return `${str.slice(0, 37)}...`;

  return `${str}${units ? ` ${units}` : ""}`;
}

export default function App() {
  const [view, setView] = useState("home"); // "home" | "admin" | "guest"
  const [host, setHost] = useState(null);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const activeToken = view === "guest" ? GUEST_TOKEN : ADMIN_TOKEN;

  const fetchData = async (mode = view) => {
    const token = mode === "guest" ? GUEST_TOKEN : ADMIN_TOKEN;
    if (!token) {
      setError(
        `Missing ${mode === "guest" ? "VITE_ZABBIX_GUEST_TOKEN" : "VITE_ZABBIX_ADMIN_TOKEN"} in .env`
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [hosts, itemList] = await Promise.all([
        zabbixCall(
          "host.get",
          {
            hostids: ["10084"],
            output: ["hostid", "host", "name", "status"],
            selectInterfaces: ["ip", "port"],
          },
          token
        ),
        zabbixCall(
          "item.get",
          {
            hostids: ["10084"],
            monitored: true,
            output: [
              "itemid",
              "name",
              "lastvalue",
              "units",
              "lastclock",
              "state",
            ],
            selectTags: "extend",
            sortfield: "name",
          },
          token
        ),
      ]);

      setHost(hosts[0] || null);
      setItems(itemList || []);
      setError(null);
    } catch (err) {
      setError(err.message || "Failed to connect to Zabbix");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (view === "home") return;
    fetchData(view);
    const interval = setInterval(() => fetchData(view), 10_000);
    return () => clearInterval(interval);
  }, [view]);

  const isEnabled = host?.status === "0";
  const supportedCount = items.filter((i) => i.state === "0").length;

  // ── 1. MAIN LANDING PAGE ──────────────────────────────────────────────────
  if (view === "home") {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-3xl w-full">
          <div className="text-center mb-10">
            <h1 className="text-3xl font-bold tracking-tight text-white">
              Alok-Local-Zabbix Portal
            </h1>
            <p className="text-sm text-slate-400 mt-2">
              Choose a monitoring view to inspect live Zabbix 7.0 LTS data
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            {/* Admin Monitor Card */}
            <button
              onClick={() => setView("admin")}
              className="group text-left rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-sm transition hover:border-indigo-500 hover:bg-slate-900/80 cursor-pointer"
            >
              <div className="inline-flex items-center justify-center rounded-lg bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-400 mb-4">
                Admin Token
              </div>
              <h2 className="text-2xl font-bold text-white group-hover:text-indigo-400 transition">
                Admin Monitor
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                View all system metrics, category tags, internal item IDs, host
                IP/port, and unsupported items.
              </p>
              <div className="mt-6 text-sm font-medium text-indigo-400">
                Open Admin Dashboard →
              </div>
            </button>

            {/* Guest Monitor Card */}
            <button
              onClick={() => setView("guest")}
              className="group text-left rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-sm transition hover:border-emerald-500 hover:bg-slate-900/80 cursor-pointer"
            >
              <div className="inline-flex items-center justify-center rounded-lg bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400 mb-4">
                Guest Token
              </div>
              <h2 className="text-2xl font-bold text-white group-hover:text-emerald-400 transition">
                Guest Monitor
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                View a clean, read-only summary of system health, memory, CPU,
                and uptime without internal details.
              </p>
              <div className="mt-6 text-sm font-medium text-emerald-400">
                Open Guest Dashboard →
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── 2. GUEST MONITOR VIEW ─────────────────────────────────────────────────
  if (view === "guest") {
    const guestKeywords = [
      "Available memory",
      "Memory utilization",
      "CPU utilization",
      "System uptime",
      "Load average (1m avg)",
      "Total memory",
      "Zabbix agent ping",
      "Host name",
    ];

    const guestItems = items.filter(
      (item) =>
        item.state === "0" &&
        guestKeywords.some((kw) =>
          item.name.toLowerCase().includes(kw.toLowerCase())
        )
    );

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 p-6 sm:p-10">
        <div className="max-w-5xl mx-auto">
          <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <button
                onClick={() => setView("home")}
                className="text-xs font-medium text-slate-400 hover:text-white mb-2 cursor-pointer"
              >
                ← Back to Main Page
              </button>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                Guest Monitor
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Public system health summary •{" "}
                <span className={isEnabled ? "text-emerald-400" : "text-red-400"}>
                  {isEnabled ? "System Online" : "Offline"}
                </span>
              </p>
            </div>
            <button
              onClick={() => fetchData("guest")}
              className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-500 rounded-lg transition cursor-pointer"
            >
              Refresh
            </button>
          </header>

          {error && (
            <div className="mb-6 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
              <strong>Error:</strong> {error}
            </div>
          )}

          {loading ? (
            <p className="text-slate-400">Loading summary metrics...</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {guestItems.map((item) => {
                const updatedAt =
                  item.lastclock && item.lastclock !== "0"
                    ? new Date(Number(item.lastclock) * 1000).toLocaleTimeString()
                    : "--";

                return (
                  <div
                    key={item.itemid}
                    className="rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-sm flex flex-col justify-between"
                  >
                    <div className="text-sm font-medium text-slate-400">
                      {item.name}
                    </div>
                    <div className="mt-3 text-2xl font-bold text-emerald-400 truncate">
                      {formatValue(item.lastvalue, item.units)}
                    </div>
                    <div className="mt-2 text-xs text-slate-500">
                      Updated: {updatedAt}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── 3. ADMIN MONITOR VIEW ─────────────────────────────────────────────────
  const categories = [
    "all",
    ...new Set(
      items
        .map((i) => i.tags?.find((t) => t.tag === "component")?.value)
        .filter(Boolean)
    ),
  ].sort();

  const filteredItems = items.filter((item) => {
    const matchesSearch = item.name
      .toLowerCase()
      .includes(search.toLowerCase());
    const componentTag = item.tags?.find((t) => t.tag === "component")?.value;
    const matchesCategory =
      activeCategory === "all" || componentTag === activeCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 sm:p-10">
      <div className="max-w-7xl mx-auto">
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <button
              onClick={() => setView("home")}
              className="text-xs font-medium text-slate-400 hover:text-white mb-2 cursor-pointer"
            >
              ← Back to Main Page
            </button>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Admin Monitor
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              {host
                ? `${host.name} (${host.interfaces?.[0]?.ip}:${host.interfaces?.[0]?.port})`
                : "Connecting..."}
              {" • "}
              <span className={isEnabled ? "text-emerald-400" : "text-red-400"}>
                {isEnabled ? "Monitored" : "Disabled"}
              </span>
              {" • "}
              <span>
                Showing {filteredItems.length} of {items.length} metrics (
                {supportedCount} normal)
              </span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="text"
              placeholder="Search any metric..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              onClick={() => fetchData("admin")}
              className="px-4 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-500 rounded-lg transition cursor-pointer"
            >
              Refresh
            </button>
          </div>
        </header>

        {/* Category Filter Tabs */}
        <div className="mb-6 flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`rounded-full px-3.5 py-1 text-xs font-medium capitalize transition cursor-pointer ${
                activeCategory === cat
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
            <strong>Error:</strong> {error}
          </div>
        )}

        {loading ? (
          <p className="text-slate-400">Loading all Zabbix metrics...</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filteredItems.map((item) => {
              const updatedAt =
                item.lastclock && item.lastclock !== "0"
                  ? new Date(Number(item.lastclock) * 1000).toLocaleTimeString()
                  : "--";
              const isUnsupported = item.state === "1";

              return (
                <div
                  key={item.itemid}
                  className={`rounded-xl border p-4 shadow-sm flex flex-col justify-between ${
                    isUnsupported
                      ? "border-amber-500/30 bg-slate-900/60"
                      : "border-slate-800 bg-slate-900"
                  }`}
                >
                  <div className="text-xs font-medium text-slate-400 line-clamp-2">
                    {item.name}
                  </div>
                  <div className="text-xs font-medium text-slate-50 line-clamp-2">
                    {item.tags?.map((t) => (
                      <span
                        key={t.tag}
                        className="inline-block mr-1 mb-1 rounded-2xl px-2 py-0.5 text-sm font-black text=amber-400">
                        [{t.tag}:{t.value}]
                      </span>
                    ))}
                  </div>
                  <div
                    className={`mt-3 text-lg font-bold truncate ${
                      isUnsupported ? "text-amber-400" : "text-indigo-400"
                    }`}
                  >
                    {isUnsupported
                      ? "Not supported"
                      : formatValue(item.lastvalue, item.units)}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span>ID: {item.itemid}</span>
                    <span>{updatedAt}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
