import { signOut } from "@/lib/flashpointAuth";

export async function POST() {
  await signOut();
  return Response.json({ ok: true });
}
