// SEED · Hetzner Cloud: rent, list and release seed nodes.
// A node is one small server plus one volume sized for its model, running
// OpenFace's own CLI (`openface pull <repo> --seed`). Needs HCLOUD_TOKEN,
// which the operator sets in Vercel; without it the engine stays off.
const API = process.env.HCLOUD_API || 'https://api.hetzner.cloud/v1';

async function hz(path, opt = {}) {
  const token = process.env.HCLOUD_TOKEN;
  if (!token) throw new Error('HCLOUD_TOKEN is not set');
  const r = await fetch(API + path, {
    ...opt,
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(opt.headers || {}) },
    signal: AbortSignal.timeout(15000),
  });
  const t = await r.text();
  let j = null; try { j = t ? JSON.parse(t) : {}; } catch (e) { j = { raw: t }; }
  if (!r.ok) { const e = new Error(`hetzner ${r.status} ${(j && j.error && j.error.message) || t.slice(0, 200)}`); e.status = r.status; throw e; }
  return j;
}

// Cheapest current x86 type per location, with its monthly and hourly gross price, plus volume €/GB-month.
async function catalog() {
  const [p, t] = await Promise.all([hz('/pricing'), hz('/server_types?per_page=50')]);
  const pr = p.pricing || {};
  const volGb = Number(pr.volume && pr.volume.price_per_gb_month && pr.volume.price_per_gb_month.gross) || null;
  const best = {};
  for (const st of t.server_types || []) {
    if (st.deprecated || (st.deprecation && st.deprecation.unavailable_after) || st.architecture !== 'x86') continue;
    if (Number(st.memory) < 2 || Number(st.cores) < 2) continue;
    for (const pz of st.prices || []) {
      const monthly = Number(pz.price_monthly && pz.price_monthly.gross), hourly = Number(pz.price_hourly && pz.price_hourly.gross);
      if (!monthly) continue;
      const cur = best[pz.location];
      if (!cur || monthly < cur.monthly) best[pz.location] = { type: st.name, monthly, hourly, traffic: Number(pz.included_traffic) || 0, cores: st.cores, memory: st.memory };
    }
  }
  return { currency: pr.currency || 'EUR', volumeGbMonth: volGb, locations: best, at: Date.now() };
}

function cloudInit({ repo, site, node, key, volumeId }) {
  const q = s => String(s).replace(/[^A-Za-z0-9._\/-]/g, '');
  const mount = `/mnt/HC_Volume_${Number(volumeId)}`;
  return `#cloud-config
# SEED node ${q(node)}: keeps ${q(repo)} seeded with OpenFace's own CLI.
package_update: true
packages: [curl, ca-certificates]
write_files:
  - path: /etc/systemd/system/seed-node.service
    content: |
      [Unit]
      Description=SEED node: seeds ${q(repo)}
      After=network-online.target
      Wants=network-online.target
      [Service]
      WorkingDirectory=${mount}
      ExecStart=/usr/local/bin/openface pull ${q(repo)} --seed --catalog https://openface.co
      Restart=always
      RestartSec=60
      [Install]
      WantedBy=multi-user.target
  - path: /usr/local/bin/seed-beat
    permissions: '0755'
    content: |
      #!/bin/sh
      USED=$(du -sb ${mount} 2>/dev/null | cut -f1)
      UP=$(systemctl is-active seed-node >/dev/null 2>&1 && echo 1 || echo 0)
      curl -fsS -m 20 -X POST "https://${q(site)}/api/seed?a=beat" -H 'content-type: application/json' \\
        -d "{\\"node\\":\\"${q(node)}\\",\\"key\\":\\"${q(key)}\\",\\"used\\":\${USED:-0},\\"up\\":\${UP}}" >/dev/null 2>&1 || true
runcmd:
  - passwd -l root
  - curl -fsSL https://openface.co/install.sh | sh
  - systemctl daemon-reload
  - systemctl enable --now seed-node
  - (crontab -l 2>/dev/null; echo "*/5 * * * * /usr/local/bin/seed-beat") | crontab -
  - /usr/local/bin/seed-beat
`;
}

async function createNode({ name, location, type, sizeGb, labels, repo, site, key }) {
  const v = await hz('/volumes', { method: 'POST', body: JSON.stringify({ name: name + '-v', size: Math.max(10, Math.min(10240, Math.ceil(sizeGb))), location, format: 'ext4', automount: false, labels }) });
  const volumeId = v.volume.id;
  let s;
  try {
    s = await hz('/servers', { method: 'POST', body: JSON.stringify({
      name, server_type: type, image: 'ubuntu-24.04', location, volumes: [volumeId], automount: true, labels,
      public_net: { enable_ipv4: true, enable_ipv6: true },
      user_data: cloudInit({ repo, site, node: name, key, volumeId }),
    }) });
  } catch (e) {
    await hz('/volumes/' + volumeId, { method: 'DELETE' }).catch(() => {});
    throw e;
  }
  return { serverId: s.server.id, volumeId, ip: s.server.public_net && s.server.public_net.ipv4 ? s.server.public_net.ipv4.ip : null, status: s.server.status };
}

async function deleteServer(id) { try { await hz('/servers/' + id, { method: 'DELETE' }); return true; } catch (e) { if (e.status === 404) return true; throw e; } }
async function deleteVolume(id) { try { await hz('/volumes/' + id, { method: 'DELETE' }); return true; } catch (e) { if (e.status === 404) return true; return false; } }
async function listServers() { const r = await hz('/servers?label_selector=app%3Dseed&per_page=50'); return r.servers || []; }

module.exports = { catalog, createNode, deleteServer, deleteVolume, listServers, cloudInit, on: () => !!process.env.HCLOUD_TOKEN };
