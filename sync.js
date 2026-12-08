const collections = {
  products: item => item.id,
  clients: item => item.id,
  pedidos: item => item.id,
  orcamentos: item => item.id,
  das: item => item.period,
  rates: item => [item.channel,item.brand,item.method,item.installments].join('/')
};

function same(a,b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b,key) && same(a[key],b[key]));
}

function mergeValues(base, local, remote, preferLocal) {
  const merged = new Map(remote);
  for (const [key,value] of local) {
    const before = base.get(key);
    const existing = remote.get(key);
    if (same(value,before)) continue;
    if (!same(existing,before) && !same(existing,value) && existing !== undefined && !preferLocal) {
      throw new Error('conflict');
    }
    merged.set(key,value);
  }
  return merged;
}

export function mergeSnapshots(base, local, remote, preferLocal = false) {
  const merged = {};
  for (const [name,getKey] of Object.entries(collections)) {
    const entries = snapshot => new Map(snapshot[name].map(item => [getKey(item),item]));
    merged[name] = [...mergeValues(entries(base),entries(local),entries(remote),preferLocal).values()];
  }
  merged.settings = Object.fromEntries(mergeValues(...[base,local,remote].map(
    state => new Map(Object.entries(state.settings))),preferLocal));
  for (const name of ['pedidos','orcamentos']) {
    merged[name].sort((a,b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  }
  return merged;
}

export function connectWorkspace({client,initial,read,replace,changed,status}) {
  let owner = null;
  let running = false;
  let dirty = false;

  async function sync(preferLocal = false) {
    if (!owner || running) return;
    const user = owner;
    const syncKey = 'invoice-sync:' + user;
    running = true;
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        dirty = false;
        status('Sincronizando…');
        const {data:remote,error} = await client.from('invoice_workspace')
          .select('revision,snapshot').eq('user_id',user).maybeSingle();
        if (error) throw error;
        if (owner !== user) return;
        const local = read();
        const base = JSON.parse(localStorage.getItem(syncKey) || 'null') ?? initial;
        const snapshot = remote ? mergeSnapshots(base,local,remote.snapshot,preferLocal) : local;
        if (!remote || !same(snapshot,remote.snapshot)) {
          const table = client.from('invoice_workspace');
          const request = remote
            ? table.update({snapshot,revision:remote.revision + 1}).eq('user_id',user).eq('revision',remote.revision)
            : table.insert({user_id:user,snapshot});
          const {data,error:writeError} = await request.select('revision');
          if (writeError?.code === '23505' || (!writeError && !data.length)) continue;
          if (writeError) throw writeError;
        }
        if (owner !== user) return;
        const current = read();
        const combined = same(current,local) ? snapshot : mergeSnapshots(local,current,snapshot,true);
        localStorage.setItem(syncKey,JSON.stringify(snapshot));
        if (!same(combined,current)) replace(combined);
        if (!same(snapshot,combined) || dirty) continue;
        status('Sincronizado');
        return;
      }
      status('Sincronização pendente. Tentaremos novamente.');
    } catch (error) {
      status(error.message === 'conflict'
        ? 'O mesmo registro mudou em outro dispositivo. Sua versão segue salva neste navegador.'
        : 'Sincronização pendente. Sua cópia permanece neste navegador.',error.message === 'conflict');
    } finally {
      running = false;
      if (owner && (owner !== user || dirty)) void sync();
    }
  }

  function authenticate(session) {
    const next = session?.user.id ?? null;
    if (owner === next) return;
    owner = next;
    changed(owner);
    if (owner) void sync();
    else status('Dados neste navegador · entre para sincronizar');
  }

  client.auth.onAuthStateChange((_event,session) => setTimeout(() => authenticate(session),0));
  window.addEventListener('online',() => sync());
  window.addEventListener('focus',() => sync());
  setInterval(() => sync(),30000);
  return { sync, saved() { dirty = true; void sync(); } };
}
