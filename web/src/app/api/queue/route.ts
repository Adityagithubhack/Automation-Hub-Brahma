import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET() {
  try {
    const filePath = path.join(
      process.cwd(),
      "..",
      "testing",
      "daily-engagement-queue.json"
    );

    const file = fs.readFileSync(filePath, "utf-8");
    const data = JSON.parse(file);

    return NextResponse.json(data);
  } catch (error) {
    console.error("Queue read error:", error);

    return NextResponse.json(
      {
        error: "Unable to load engagement queue",
      },
      { status: 500 }
    );
  }
}