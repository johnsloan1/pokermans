import { call, callJson, type Api } from './api';

/** Study material the admin uploaded for this player, waiting on the server. */
export interface MaterialDrop {
  id: string;
  subject: string;
  unit: string | null;
  note: string | null;
  createdAt: string;
  files: { idx: number; name: string; type: string; size: number }[];
}

/** `sets=1` tells the server this version of the app can open ready-made sets; older ones never see them. */
export async function pendingMaterial(api: Api): Promise<MaterialDrop[]> {
  return (await callJson<{ drops: MaterialDrop[] }>(api, 'GET', '/api/materials?sets=1')).drops;
}

export async function downloadMaterial(api: Api, drop: MaterialDrop): Promise<File[]> {
  const out: File[] = [];
  for (const f of drop.files) {
    const res = await call(api, 'GET', `/api/materials/${encodeURIComponent(drop.id)}/files/${f.idx}`);
    if (!res.ok) throw new Error(`Couldn't download ${f.name}.`);
    out.push(new File([await res.blob()], f.name, { type: f.type }));
  }
  return out;
}

/** Tell the server it arrived; the server then deletes its copy. */
export async function confirmMaterial(api: Api, dropId: string): Promise<void> {
  await callJson(api, 'POST', `/api/materials/${encodeURIComponent(dropId)}/applied`);
}
