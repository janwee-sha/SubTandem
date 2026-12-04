import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rootFile = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("IINA package manifest", () => {
  it("declares the player and global entry fields understood by IINA", () => {
    const manifest = JSON.parse(rootFile("Info.json")) as Record<string, unknown>;

    expect(manifest.entry).toBe("dist/main.js");
    expect(manifest.globalEntry).toBe("dist/global.js");
    expect(manifest).not.toHaveProperty("global");
    expect(manifest.permissions).toEqual(["network-request", "file-system", "video-overlay"]);
    expect(manifest.permissionDescriptions).not.toHaveProperty("show-alert");
    expect(manifest.version).toBe("0.3.1");
    expect(manifest.ghRepo).toBe("janwee-sha/SubTandem");
    expect(manifest.ghVersion).toBe(3001);
  });

  it("declares the product description without temporary display files", () => {
    const manifest = JSON.parse(rootFile("Info.json")) as {
      description: string;
      minIINAVersion: string;
      permissions: string[];
      allowedDomains: string[];
      permissionDescriptions: Record<string, string>;
    };

    expect(manifest.description).toBe(
      "A powerful plugin for real-time AI-powered bilingual subtitle translation.",
    );
    expect(manifest.minIINAVersion).toBe("1.4.0");
    expect(manifest.permissions).toEqual(["network-request", "file-system", "video-overlay"]);
    expect(manifest.allowedDomains).toEqual(["127.0.0.1"]);
    expect(manifest.permissionDescriptions["file-system"]).not.toMatch(
      /translated subtitle data|translated subtitle file/i,
    );
  });

  it("discloses subtitle-free model discovery without widening permissions", () => {
    const manifest = JSON.parse(rootFile("Info.json")) as {
      permissions: string[];
      allowedDomains: string[];
      permissionDescriptions: Record<string, string>;
    };
    expect(manifest.permissions).toEqual(["network-request", "file-system", "video-overlay"]);
    expect(manifest.allowedDomains).toEqual(["127.0.0.1"]);
    expect(manifest.permissionDescriptions["network-request"]).toMatch(
      /edited endpoints.*subtitle-free model-list requests/i,
    );
    expect(manifest.permissionDescriptions["network-request"]).toMatch(
      /globally enabled profile revision receives nearby subtitle text.*current video title/i,
    );
    expect(manifest.permissionDescriptions["network-request"]).toMatch(
      /DeepSeek.*api\.deepseek\.com.*before the Profile is enabled/i,
    );
    expect(manifest.permissionDescriptions["network-request"]).toMatch(
      /Claude.*api\.anthropic\.com.*before the Profile is enabled/i,
    );
    expect(manifest.permissionDescriptions["network-request"]).toMatch(/without an API key/i);
  });

  it("declares only the non-interactive translation overlay permission and default position", () => {
    const manifest = JSON.parse(rootFile("Info.json")) as {
      permissions: string[];
      permissionDescriptions: Record<string, string>;
      preferenceDefaults: Record<string, unknown>;
    };

    expect(
      manifest.permissions.filter((permission) => permission === "video-overlay"),
    ).toHaveLength(1);
    expect(manifest.permissionDescriptions["video-overlay"]).toMatch(
      /local non-interactive translation overlay/i,
    );
    expect(manifest.preferenceDefaults.translationOverlayPosition).toBe(0);
  });

  it("rejects runtime state and sensitive material from the package", () => {
    const verify = rootFile("scripts/verify-package.sh");
    const pack = rootFile("scripts/pack.sh");
    expect(verify).toMatch(/credentials\.json/);
    expect(verify).toMatch(/@data/);
    expect(verify).toMatch(/@tmp/);
    expect(pack).toMatch(/node_modules.*specs.*tests.*src.*@data.*@tmp/);
    expect(pack).toMatch(/credentials\\\.json/);
  });

  it("locks the exact minimal FFmpeg source and component allowlist", () => {
    const lock = JSON.parse(rootFile("native/ffmpeg.lock.json")) as {
      version: string;
      sourceUrl: string;
      sha256: string;
      license: string;
      configure: string[];
      protocols: string[];
      demuxers: string[];
      decoders: string[];
      codecWhitelist: string[];
    };

    expect(lock.version).toBe("8.1.2");
    expect(lock.sourceUrl).toBe("https://ffmpeg.org/releases/ffmpeg-8.1.2.tar.xz");
    expect(lock.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(lock.license).toBe("LGPL-2.1-or-later");
    expect(lock.configure).toEqual(
      expect.arrayContaining([
        "--disable-everything",
        "--disable-autodetect",
        "--disable-network",
        "--disable-gpl",
        "--disable-nonfree",
        "--disable-version3",
        "--enable-protocol=file",
        "--enable-demuxer=matroska,mov",
        "--enable-decoder=subrip,ass,ssa,movtext",
      ]),
    );
    expect(lock.protocols).toEqual(["file"]);
    expect(lock.demuxers).toEqual(["matroska", "mov"]);
    expect(lock.decoders).toEqual(["subrip", "ass", "ssa", "movtext"]);
    expect(lock.codecWhitelist).toEqual(["subrip", "ass", "ssa", "mov_text"]);
  });

  it("builds and packages exactly three named native executables", () => {
    const scripts = [
      rootFile("scripts/build-ffmpeg.sh"),
      rootFile("scripts/build-native.sh"),
      rootFile("scripts/test-native.sh"),
      rootFile("scripts/verify-package.sh"),
      rootFile("scripts/pack.sh"),
    ].join("\n");

    expect(scripts).toContain("subtandem-transport");
    expect(scripts).toContain("subtandem-subtitle-extractor");
    expect(scripts).toContain("subtandem-style-picker");
    expect(scripts).toContain("native/ffmpeg.lock.json");
  });

  it("pins Swift Build to one architecture with macOS 12 destinations", () => {
    const nativeBuild = rootFile("scripts/build-native.sh");

    expect(nativeBuild.match(/swift build --build-system swiftbuild/g)).toHaveLength(2);
    expect(nativeBuild).toContain('--destination "$DESTINATION_PATH" --arch "$ARCH"');
    expect(nativeBuild).toContain('"$ARCH-apple-macosx12.0"');
    expect(nativeBuild).not.toContain('--triple "$ARCH-apple-macosx12.0"');
    expect(nativeBuild).not.toContain("--build-system native");
  });

  it("requires compliance files and exactly three universal packaged native executables", () => {
    const verify = rootFile("scripts/verify-package.sh");
    const pack = rootFile("scripts/pack.sh");
    for (const required of [
      "LICENSE",
      "THIRD_PARTY_NOTICES.txt",
      "dist/native/subtandem-transport",
      "dist/native/subtandem-subtitle-extractor",
      "dist/native/SubTandemStylePicker.app/Contents/MacOS/subtandem-style-picker",
    ]) {
      expect(`${verify}\n${pack}`).toContain(required);
    }
    expect(verify).toContain("lipo");
    expect(verify).toContain("codesign --verify --strict");
    expect(verify).toContain("otool -L");
    expect(verify).toContain("12.0");
    expect(verify).toContain("plugin-update-metadata.mjs");
  });

  it("verifies each native architecture separately for both Apple lipo implementations", () => {
    for (const path of ["scripts/build-native.sh", "scripts/verify-package.sh"]) {
      const checks = rootFile(path).match(/^\s*lipo "\$HELPER" -verify_arch .+$/gm);
      expect(checks?.map((check) => check.trim())).toEqual([
        'lipo "$HELPER" -verify_arch arm64',
        'lipo "$HELPER" -verify_arch x86_64',
      ]);
    }
  });

  it("describes the authenticated style picker without widening network destinations", () => {
    const manifest = JSON.parse(rootFile("Info.json")) as {
      allowedDomains: string[];
      permissionDescriptions: Record<string, string>;
    };
    expect(manifest.allowedDomains).toEqual(["127.0.0.1"]);
    expect(manifest.permissionDescriptions["network-request"]).toMatch(
      /authenticated loopback.*style picker/i,
    );
    expect(manifest.permissionDescriptions["file-system"]).toMatch(
      /execute.*bundled.*style picker/i,
    );
  });

  it("runs style-picker Swift tests and excludes its sources from the formal package", () => {
    const nativeTests = rootFile("scripts/test-native.sh");
    const nativeBuild = rootFile("scripts/build-native.sh");
    const verify = rootFile("scripts/verify-package.sh");
    const pack = rootFile("scripts/pack.sh");
    expect(nativeTests).toContain("native/style-picker/Tests/SubTandemStylePickerTests");
    expect(nativeTests).toContain("ColorPickerTests.swift");
    expect(nativeBuild).toContain('STYLE_PICKER_PACKAGE="$ROOT_DIR/native/style-picker"');
    expect(nativeBuild).toContain("subtandem-style-picker");
    expect(verify).toContain("SubTandemStylePicker.app");
    expect(verify).toContain("Contents/MacOS/subtandem-style-picker");
    expect(pack).toContain(
      "dist/native/SubTandemStylePicker.app/Contents/MacOS/subtandem-style-picker",
    );
    expect(pack).toMatch(/\^native\//);
  });

  it("limits source and object scans to the runtime distribution tree", () => {
    const verify = rootFile("scripts/verify-package.sh");

    expect(verify).toContain('find "$PACKAGE_DIR/dist" -type f');
    expect(verify).not.toContain("find \"$PACKAGE_DIR\" -type f \\( -name '*.a'");
  });

  it("audits the bundle for removed subtitle publication paths while allowing extraction input", () => {
    const verify = rootFile("scripts/verify-package.sh");

    expect(verify).toContain("sub-add");
    expect(verify).toContain("sub-remove");
    expect(verify).toContain("secondary-sid");
    expect(verify).toContain("@tmp/subtandem-[^/]*\\.srt");
    expect(verify).toContain("@tmp/subtandem-extraction");
  });

  it("builds and verifies the local Overlay target without the removed mpv OSD path", () => {
    const build = rootFile("scripts/build-plugin.sh");
    const verify = rootFile("scripts/verify-package.sh");
    const pack = rootFile("scripts/pack.sh");
    const runtime = [
      rootFile("src/runtime/main.ts"),
      rootFile("src/runtime/adapters/iina/webview-translation-overlay.ts"),
    ].join("\n");
    expect(build).toContain("--target overlay");
    expect(verify).toContain("dist/ui/overlay.html");
    expect(verify).toMatch(/Content-Security-Policy/);
    expect(verify).toMatch(/type="module"/);
    expect(pack).toContain("dist/ui/overlay.html");
    expect(runtime).not.toContain('command("osd-overlay"');
    expect(runtime).not.toContain("subtitle-overlay");
  });
});
