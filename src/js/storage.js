/**
 * Armazenamento local em IndexedDB.
 *
 * Três "lojas":
 *  - boards: as pranchas (itens, ligações, vista), indexadas por id
 *  - blobs:  os arquivos de imagem originais, indexados por id
 *  - meta:   chaves soltas (ex.: qual prancha estava aberta)
 *
 * Toda operação devolve uma Promise que nunca rejeita: em caso de falha resolve
 * `undefined`, para que a interface siga funcionando mesmo sem armazenamento
 * (navegação privada, cota cheia etc.).
 *
 * O nome do banco continua "prancha" para preservar dados criados antes do app
 * se chamar Pranch.
 */
const DB_NAME = 'prancha';
const DB_VERSION = 1;

export const store = {
  db: null,

  open() {
    return new Promise(res => {
      try {
        const r = indexedDB.open(DB_NAME, DB_VERSION);
        r.onupgradeneeded = () => {
          const d = r.result;
          d.createObjectStore('boards', { keyPath: 'id' });
          d.createObjectStore('blobs');
          d.createObjectStore('meta');
        };
        r.onsuccess = () => { this.db = r.result; res(true); };
        r.onerror = () => res(false);
        r.onblocked = () => res(false);
      } catch (e) { res(false); }
    });
  },

  req(name, mode, fn) {
    return new Promise(res => {
      if (!this.db) return res(undefined);
      try {
        const tx = this.db.transaction(name, mode);
        const rq = fn(tx.objectStore(name));
        let out;
        rq.onsuccess = () => { out = rq.result === undefined ? null : rq.result; };
        tx.oncomplete = () => res(out);
        tx.onerror = tx.onabort = () => res(undefined);
      } catch (e) { res(undefined); }
    });
  },

  get(n, k) { return this.req(n, 'readonly', s => s.get(k)); },
  all(n) { return this.req(n, 'readonly', s => s.getAll()); },
  keys(n) { return this.req(n, 'readonly', s => s.getAllKeys()); },
  put(n, v, k) { return this.req(n, 'readwrite', s => (k === undefined ? s.put(v) : s.put(v, k))); },
  del(n, k) { return this.req(n, 'readwrite', s => s.delete(k)); },
};
