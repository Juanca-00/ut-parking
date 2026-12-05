// Diagnóstico de conexión a MongoDB Atlas.  Uso:  node diagnostico-mongo.js
require('dotenv').config();
const dns = require('dns');
const net = require('net');
const tls = require('tls');
const mongoose = require('mongoose');

const uri = process.env.MONGO_URI || '';
const ocultar = (u) => u.replace(/\/\/([^:]+):[^@]+@/, '//$1:****@');

async function main() {
  console.log('URI (sin contraseña):', ocultar(uri));
  const host = (uri.match(/@([^/?]+)/) || [])[1];
  if (!uri.startsWith('mongodb+srv://') || !host) {
    console.log('La URI no es mongodb+srv; se omiten las pruebas de DNS.');
  } else {
    // 1. DNS SRV (con el DNS de tu PC y con Google)
    let servidores = [];
    for (const [nombre, dnsServers] of [['DNS de tu PC', null], ['DNS de Google 8.8.8.8', ['8.8.8.8']]]) {
      const r = new dns.promises.Resolver();
      if (dnsServers) r.setServers(dnsServers);
      try {
        const srv = await r.resolveSrv(`_mongodb._tcp.${host}`);
        servidores = srv.map(s => ({ name: s.name, port: s.port }));
        console.log(`\n[1] ${nombre}: OK ->`, servidores.map(s => s.name).join(', '));
      } catch (e) {
        console.log(`\n[1] ${nombre}: FALLÓ (${e.code || e.message})`);
      }
    }

    // 2. Puerto TCP 27017 y TLS de cada servidor
    for (const s of servidores) {
      const tcp = await new Promise((ok) => {
        const sock = net.connect({ host: s.name, port: s.port, timeout: 6000 }, () => { sock.destroy(); ok('OK'); });
        sock.on('timeout', () => { sock.destroy(); ok('TIEMPO AGOTADO (puerto bloqueado por la red/firewall)'); });
        sock.on('error', (e) => ok('ERROR ' + e.code));
      });
      const tlsRes = tcp !== 'OK' ? '-' : await new Promise((ok) => {
        const t = tls.connect({ host: s.name, port: s.port, servername: s.name, timeout: 6000 }, () => { t.destroy(); ok('OK'); });
        t.on('timeout', () => { t.destroy(); ok('TIEMPO AGOTADO'); });
        t.on('error', (e) => ok('ERROR ' + (e.code || e.message)));
      });
      console.log(`[2] ${s.name}:${s.port}  TCP: ${tcp}  |  TLS: ${tlsRes}`);
    }
  }

  // 3. Conexión real con Mongoose (incluye usuario/contraseña)
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    console.log('\n[3] Mongoose: CONECTADO correctamente ✅');
  } catch (e) {
    console.log('\n[3] Mongoose: FALLÓ ->', e.message);
    const servers = e.reason?.servers;
    if (servers) for (const [h, d] of servers) console.log('   -', h, '->', d.error?.message || d.type);
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}
main();
