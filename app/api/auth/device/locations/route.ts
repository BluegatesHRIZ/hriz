import { NextResponse } from "next/server";
import { listDeviceLocations } from "@/lib/services/device.service";
import type { DeviceLocationOption } from "@/lib/types/devices";

/**
 * GET /api/auth/device/locations
 * Public: the sign-in page asks for the device's location before anyone signs
 * in. Returns only the id and name of active locations, and nothing at all
 * while device registration is turned off.
 */
export async function GET() {
  try {
    return NextResponse.json<DeviceLocationOption[]>(await listDeviceLocations(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Device locations error:", error);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}
