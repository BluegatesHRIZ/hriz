import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { recordDeviceScan } from "@/lib/services/attendance.service";
import { parseScanTime } from "@/lib/utils/deviceScan";
import { getAppWallClock } from "@/lib/utils/time";

interface UFaceRecognition {
  deviceKey?: string;
  ip?: string;
  personId?: string;
  time?: string | number;
  date?: string | number;
  type?: string;
}

/** How far ahead a scanner's clock may run before its time is not trusted. */
const CLOCK_DRIFT_MS = 5 * 60_000;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as UFaceRecognition;

    const { ip, personId, time, date, deviceKey } = body;

    if (!personId || personId === "STRANGERBABY") {
      return NextResponse.json({ message: "Unidentified person" }, { status: 400 });
    }

    // Validate device is registered and authorized
    const device = await prisma.terminal.findFirst({
      where: {
        ter_status: 1,
        OR: [...(ip ? [{ ter_ip: ip }] : []), ...(deviceKey ? [{ ter_biokey: deviceKey }] : [])],
      },
    });

    if (!device) {
      return NextResponse.json({ message: "Device not registered" }, { status: 400 });
    }

    // A live scan has only just happened, so when the scanner's own time is missing,
    // unreadable or in the future, the time it arrived is the right one.
    const now = getAppWallClock();
    const scanned = parseScanTime(date, time);
    const at = scanned && scanned.getTime() <= now.getTime() + CLOCK_DRIFT_MS ? scanned : now;

    const result = await recordDeviceScan({
      empId: personId,
      at,
      ip: ip ?? null,
      location: device.ter_loc,
    });
    if (result === "unknown-employee") {
      return NextResponse.json({ message: "Unidentified person" }, { status: 400 });
    }
    if (result === "duplicate") {
      return NextResponse.json({ message: "Duplicate record" }, { status: 200 });
    }
    return NextResponse.json({ message: "Recorded" }, { status: 201 });
  } catch (error) {
    console.error("UFace webhook error:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}
