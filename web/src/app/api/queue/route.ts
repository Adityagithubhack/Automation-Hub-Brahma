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

    if (!fs.existsSync(filePath)) {
      return NextResponse.json({
        posts: [],
        source: "brahma",
        message: "No LinkedIn engagement queue configured yet.",
      });
    }

    const file = fs.readFileSync(filePath, "utf-8");
    const data = JSON.parse(file);

    return NextResponse.json(data);
  } catch (error) {
    console.error("Queue read error:", error);

    return NextResponse.json({
      posts: [],
      source: "brahma",
      message: "Engagement queue is currently unavailable.",
    });
  }
}
