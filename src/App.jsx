import { useEffect, useState } from "react";

const ZABBIX_TOKEN =
  "350ec37262632586852c02d16b698900aee837886f08361e8eaeba9e68c81a3c";

async function zabbixCall(method, params) {
  const res = await fetch("/api_jsonrpc.php", {
    method: "POST",
    headers: {
      "Content-Type": "application/json-rpc",
      Authorization: `Bearer ${ZABBIX_TOKEN}`,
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

  // Format bytes cleanly into GB / MB / KB
  if (units === "B" && !Number.isNaN(num)) {
    if (num >= 1024 ** 3) return `${(num / 1024 ** 3).toFixed(2)} GB`;
    if (num >= 1024 ** 2) return `${(num / 1024 ** 2).toFixed(2)} MB`;
    if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`;
    return `${num} B`;
  }

  // Round long decimals for percentages or floats
  if (!Number.isNaN(num) && String(value).includes(".")) {
    return `${num.toFixed(2)}${units ? ` ${units}` : ""}`;
  }

  return `${value}${units ? ` ${units}` : ""}`;
}

export default function App() {
  const [host, setHost] = useState(null);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    try {
      const [hosts, itemList] = await Promise.all([
        zabbixCall("host.get", {
          hostids: ["10084"],
          output: ["hostid", "host", "name", "status"],
          selectInterfaces: ["ip", "port"],
        }),
        zabbixCall("item.get", {
          hostids: ["10084"],
          monitored: true,
          output: ["itemid", "name", "lastvalue", "units", "lastclock"],
          sortfield: "name",
          limit: 20, // Change to 50 or remove to pull all 123+ normal items
        }),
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
    fetchData();
    const interval = setInterval(fetchData, 10_000);
    return () => clearInterval(interval);
  }, []);

  const filteredItems = items.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase())
  );

  const isEnabled = host?.status === "0";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 sm:p-10">
      <div className="max-w-5xl mx-auto">
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Alok-Local-Zabbix Monitor
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              {host ? `${host.name} (${host.interfaces?.[0]?.ip}:${host.interfaces?.[0]?.port})` : "Connecting..."}
              {" • "}
              <span className={isEnabled ? "text-emerald-400" : "text-red-400"}>
                {isEnabled ? "Monitored" : "Disabled"}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="text"
              placeholder="Filter metrics..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              onClick={fetchData}
              className="px-4 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-500 rounded-lg transition cursor-pointer"
            >
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
            <strong>Error:</strong> {error}
          </div>
        )}

        {loading ? (
          <p className="text-slate-400">Loading Zabbix metrics...</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filteredItems.map((item) => {
              const updatedAt =
                item.lastclock && item.lastclock !== "0"
                  ? new Date(Number(item.lastclock) * 1000).toLocaleTimeString()
                  : "--";

              return (
                <div
                  key={item.itemid}
                  className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm flex flex-col justify-between"
                >
                  <div className="text-xs font-medium text-slate-400 line-clamp-2">
                    {item.name}
                  </div>
                  <div className="mt-3 text-xl font-bold text-indigo-400 truncate">
                    {formatValue(item.lastvalue, item.units)}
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
