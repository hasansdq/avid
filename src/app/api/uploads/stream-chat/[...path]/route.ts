import type { NextRequest } from "next/server";
import { GET as getUpload, HEAD as headUpload } from "@/app/uploads/[...path]/route";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ path: string[] }> };

export async function GET(req: NextRequest, { params }: Params) {
  const { path } = await params;
  return getUpload(req, { params: Promise.resolve({ path: ["stream-chat", ...path] }) });
}

export async function HEAD(req: NextRequest, { params }: Params) {
  const { path } = await params;
  return headUpload(req, { params: Promise.resolve({ path: ["stream-chat", ...path] }) });
}
