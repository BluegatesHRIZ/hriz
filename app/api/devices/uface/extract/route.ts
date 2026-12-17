import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth/jwt-edge";
import { prisma } from "@/lib/db/prisma";
import { recordDeviceScan } from "@/lib/services/attendance.service";
import { parseScanTime } from "@/lib/utils/deviceScan";
import { getAppWallClock } from "@/lib/utils/time";

interface UFaceRecord {
  personId?: string;
  time?: string | number;
  date?: string | number;
  type?: string;
}

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    try {
      await verifyToken(authHeader.substring(7));
    } catch {
      return NextResponse.json({ message: "Invalid token" }, { status: 401 });
    }

    const body = await request.json() as { ter_code: string; startTime?: string; endTime?: string };
    if (!body.ter_code) {
      return NextResponse.json({ message: "ter_code required" }, { status: 400 });
    }

    const device = await prisma.terminal.findUnique({ where: { ter_code: body.ter_code } });
    if (!device) {
      return NextResponse.json({ message: "Device not found" }, { status: 404 });
    }

    const pass = device.ter_biopass ?? "";
    const ip = device.ter_ip ?? "";
    // The scanner filters by its own clock, which is Philippine time.
    const now = getAppWallClock();
    const stamp = (d: Date) => d.toISOString().replace("T", " ").substring(0, 19);
    const startTime = body.startTime ?? stamp(new Date(now.getTime() - 86_400_000));
    const endTime = body.endTime ?? stamp(now);

    const url = `http://${ip}:8090/newFindRecords?personId=-1&pass=${encodeURIComponent(pass)}&startTime=${encodeURIComponent(startTime)}&endTime=${encodeURIComponent(endTime)}&length=1000`;

    let records: UFaceRecord[] = [];
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`UFace responded ${res.status}`);
      const json = await res.json() as { data?: UFaceRecord[] };
      records = json.data ?? [];
    } catch (fetchErr) {
      return NextResponse.json({ message: "Failed to reach device", detail: String(fetchErr) }, { status: 502 });
    }

    // Oldest first: whether a scan is an in or an out depends on the ones before it.
    const scans = records
      .flatMap((r) => {
        const at = parseScanTime(r.date, r.time);
        if (!r.personId || r.personId === "STRANGERBABY" || !at || at > now) return [];
        return [{ empId: r.personId, at }];
      })
      .sort((a, b) => a.at.getTime() - b.at.getTime());

    let inserted = 0;
    for (const scan of scans) {
      const result = await recordDeviceScan({ ...scan, ip, location: device.ter_loc });
      if (result === "recorded") inserted++;
    }

    await prisma.terminal.update({
      where: { ter_code: body.ter_code },
      data: { ter_logdate: new Date() },
    });

    return NextResponse.json({ inserted, total: records.length });
  } catch (error) {
    console.error("UFace extract error:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}
