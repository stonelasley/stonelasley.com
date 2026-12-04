import { ImageResponse } from "next/og";
import { siteConfig } from "@/site.config";

// The link-preview card for any page without a photo of its own (lib/metadata.ts).
export const alt = siteConfig.name;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          padding: 80,
          background: "#0a0a0a",
          color: "#fafafa",
        }}
      >
        <div style={{ fontSize: 88, fontWeight: 300, letterSpacing: -2 }}>{siteConfig.name}</div>
        <div style={{ marginTop: 24, fontSize: 36, color: "#a3a3a3" }}>
          {`${siteConfig.profile.jobTitle} · AI-augmented software development`}
        </div>
      </div>
    ),
    size
  );
}
