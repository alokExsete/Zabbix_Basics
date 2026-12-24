import { useEffect, useState } from "react";

const ZABBIX_TOKEN = "350ec37262632586852c02d16b698900aee837886f08361e8eaeba9e68c81a3c";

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

export default function App() {
  const [host, setHost] = useState(null);
  const [memoryItem, setMemoryItem] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    try {
      const [hosts, items] = await Promise.all([
        zabbixCall("host.get", {
          hostids: ["10084"],
          output: ["hostid", "host", "name", "status"],
          selectInterfaces: ["ip", "port"],
        }),
        zabbixCall("item.get", {
          itemids: ["42243"],
          output: ["itemid", "name", "lastvalue", "units", "lastclock"],
        }),
      ]);

      setHost(hosts[0] || null);
      setMemoryItem(items[0] || null);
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

  const gbValue = memoryItem
    ? (Number(memoryItem.lastvalue) / 1024 ** 3).toFixed(2)
    : "--";

  const updatedAt = memoryItem
    ? new Date(Number(memoryItem.lastclock) * 1000).toLocaleTimeString()
    : "--"; 

  const isEnabled = host?.status === "0";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 sm:p-10">
      <div className="max-w-3xl mx-auto">
        <header className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Alok-Local-Zabbix Monitor
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Live metrics from Zabbix 7.0 LTS via JSON-RPC API
            </p>
          </div>
          <button
            onClick={fetchData}
            className="px-4 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-500 rounded-lg transition cursor-pointer"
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
          <p className="text-slate-400">Loading Zabbix data...</p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            {/* Host Card */}
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-400">Host</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    isEnabled
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-red-500/15 text-red-400"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isEnabled ? "bg-emerald-400" : "bg-red-400"
                    }`}
                  />
                  {isEnabled ? "Monitored" : "Disabled"}
                </span>
              </div>
              <p className="mt-3 text-xl font-semibold">
                {host?.name ?? "Zabbix server"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Interface:{" "}
                {host?.interfaces?.[0]
                  ? `${host.interfaces[0].ip}:${host.interfaces[0].port}`
                  : "--"}
              </p>
            </div>

            {/* Available Memory Card */}
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-sm">
              <span className="text-sm font-medium text-slate-400">
                {memoryItem?.name ?? "Available memory"}
              </span>
              <p className="mt-3 text-3xl font-bold text-indigo-400">
                {gbValue}{" "}
                <span className="text-lg font-medium text-slate-400">GB</span>
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Last check: {updatedAt}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
