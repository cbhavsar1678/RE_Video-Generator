export type AspectRatioMode = "16:9" | "9:16" | "1:1";
export type SceneCategory = "intro" | "exterior" | "interior" | "outro";
export type VoiceToneMode = "excited" | "calm";
export type CameraMotionPreset =
  | "zoom-in"
  | "zoom-out"
  | "pan-left"
  | "pan-right"
  | "tilt-up"
  | "tilt-down";

export type ExportPresetId =
  | "youtube-hd-16x9"
  | "reels-hd-9x16"
  | "whatsapp-compact-9x16"
  | "instagram-square-1x1"
  | "cinema-qhd-16x9";

export type MusicTrackId =
  | "upbeat-promo"
  | "luxury-piano"
  | "warm-acoustic"
  | "cinematic-ambient"
  | "custom";

export interface MusicTrackOption {
  id: Exclude<MusicTrackId, "custom">;
  name: string;
  mood: string;
  bpm: number;
}

export const MUSIC_TRACKS: MusicTrackOption[] = [
  {
    id: "upbeat-promo",
    name: "Upbeat Modern Promo",
    mood: "Energetic & Commercial",
    bpm: 114,
  },
  {
    id: "luxury-piano",
    name: "Luxury Lounge Piano",
    mood: "Warm & Refined",
    bpm: 86,
  },
  {
    id: "warm-acoustic",
    name: "Warm Acoustic Breeze",
    mood: "Inviting & Natural",
    bpm: 96,
  },
  {
    id: "cinematic-ambient",
    name: "Cinematic Showcase",
    mood: "Spacious & Architectural",
    bpm: 78,
  },
];

export interface ExportPreset {
  id: ExportPresetId;
  name: string;
  platform: string;
  aspectRatio: AspectRatioMode;
  width: number;
  height: number;
  fps: number;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
  estSizeNote: string;
}

export const EXPORT_PRESETS: ExportPreset[] = [
  {
    id: "youtube-hd-16x9",
    name: "YouTube & Web HD",
    platform: "1080p Widescreen",
    aspectRatio: "16:9",
    width: 1920,
    height: 1080,
    fps: 30,
    videoBitsPerSecond: 8_500_000,
    audioBitsPerSecond: 192_000,
    estSizeNote: "~20 MB / 20s",
  },
  {
    id: "reels-hd-9x16",
    name: "Instagram Reels & Shorts",
    platform: "1080×1920 Vertical",
    aspectRatio: "9:16",
    width: 1080,
    height: 1920,
    fps: 30,
    videoBitsPerSecond: 8_000_000,
    audioBitsPerSecond: 192_000,
    estSizeNote: "~19 MB / 20s",
  },
  {
    id: "whatsapp-compact-9x16",
    name: "WhatsApp Status Compact",
    platform: "720×1280 Fast Share",
    aspectRatio: "9:16",
    width: 720,
    height: 1280,
    fps: 30,
    videoBitsPerSecond: 3_200_000,
    audioBitsPerSecond: 128_000,
    estSizeNote: "~8 MB / 20s",
  },
  {
    id: "instagram-square-1x1",
    name: "Square Feed Post",
    platform: "1080×1080 Social Feed",
    aspectRatio: "1:1",
    width: 1080,
    height: 1080,
    fps: 30,
    videoBitsPerSecond: 6_500_000,
    audioBitsPerSecond: 192_000,
    estSizeNote: "~15 MB / 20s",
  },
  {
    id: "cinema-qhd-16x9",
    name: "2K QHD Presentation",
    platform: "2560×1440 Master",
    aspectRatio: "16:9",
    width: 2560,
    height: 1440,
    fps: 30,
    videoBitsPerSecond: 13_500_000,
    audioBitsPerSecond: 256_000,
    estSizeNote: "~32 MB / 20s",
  },
];

export function getExportPresetById(id: ExportPresetId): ExportPreset {
  return EXPORT_PRESETS.find((p) => p.id === id) ?? EXPORT_PRESETS[0];
}

export interface ProjectMediaItem {
  id: string;
  category: "exterior" | "interior";
  title: string;
  /** Runtime display URL (static path or Object URL) */
  imageSrc: string;
  /** Persistent reference stored in Firestore/localStorage (static path or idb://...) */
  imageRef: string;
  motion?: CameraMotionPreset;
  minOverscan?: number;
}

export interface WalkthroughScene {
  id: string;
  category: SceneCategory;
  chapterLabel: string;
  title: string;
  subtitle: string;
  imageSrc: string;
  startSec: number;
  endSec: number;
  fromScale: number;
  toScale: number;
  fromPanX: number;
  toPanX: number;
  fromPanY: number;
  toPanY: number;
  minOverscan?: number;
}

export interface WalkthroughProject {
  /** Optional saved record ID when persisted in Project Library */
  id?: string;
  projectName: string;
  brandName: string;
  locationLine: string;
  propertyTagline: string;
  logoSrc: string | null;
  logoRef: string;
  introImageSrc: string | null;
  introImageRef: string;
  outroImageSrc: string | null;
  outroImageRef: string;
  mediaItems: ProjectMediaItem[];
  totalDurationSec: number;
  introDurationSec: number;
  outroDurationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  aspectRatio: AspectRatioMode;
  exportPresetId: ExportPresetId;
  bottomText: string;
  outroLine1: string;
  outroLine2: string;
  voiceoverScript: string;
  voiceName: "Kore" | "Zephyr";
  voiceTone: VoiceToneMode;
  voicePlaybackRate: number;
  voiceStartOffsetSec: number;
  ambientMusicEnabled: boolean;
  ambientMusicVolume: number;
  musicTrackId: MusicTrackId;
  showSubtleCaptions: boolean;
  keepCornerLogoOnOutro: boolean;
  updatedAtIso?: string;
}

export const CROSSFADE_SEC = 0.46;

export const VOICE_TONE_STYLES: Record<VoiceToneMode, string> = {
  excited:
    "Excited, enthusiastic, energetic, slightly fast-paced young Indian female real estate presenter speaking vibrant, cheerful Hindi and English with an upbeat smile and lively promotional energy.",
  calm:
    "Warm, poised, slow-paced Indian female luxury real estate narrator speaking clear, unhurried Hindi and English with gentle pauses between phrases.",
};

export const DEFAULT_VOICEOVER_SCRIPT =
  "गांधीनगर के रंदेसन स्थित प्रीमियम प्रोजेक्ट Siddhraj Zoey में Saiven Realty के पास 3 BHK के बेहतरीन flats resale or rent दोनों के लिए उपलब्ध हैं। GIFT City और PDEU के करीब, सभी आधुनिक सुविधाओं से लैस इन घरों की अधिक जानकारी और साइट विज़िट के लिए नीचे दिए गए नंबर पर अभी कॉल करें।";

export const DEFAULT_BUNDLED_VOICEOVER_URL =
  "/assets/aistudio/default-voiceover-siddhraj-zoey.wav";

export const SAMPLE_SAIVEN_PROJECT: WalkthroughProject = {
  projectName: "Siddhraj Zoey",
  brandName: "Saiven Realty",
  locationLine: "Randesan, Gandhinagar",
  propertyTagline: "3 BHK Residences · Resale & Rent",
  logoSrc: "/assets/aistudio/Saiven-Logo_white_dab28219.png",
  logoRef: "/assets/aistudio/Saiven-Logo_white_dab28219.png",
  introImageSrc: "/assets/aistudio/Main__1_-min_ac974225.jpg",
  introImageRef: "/assets/aistudio/Main__1_-min_ac974225.jpg",
  outroImageSrc: "/assets/aistudio/Main__1_-min_ac974225.jpg",
  outroImageRef: "/assets/aistudio/Main__1_-min_ac974225.jpg",
  mediaItems: [
    {
      id: "ext-wisteria",
      category: "exterior",
      title: "Grand Botanical Arrival",
      imageSrc:
        "/assets/aistudio/Gemini_Generated_Image_96e4kp96e4kp96e4__1_-clean_48ae37e8.png",
      imageRef:
        "/assets/aistudio/Gemini_Generated_Image_96e4kp96e4kp96e4__1_-clean_48ae37e8.png",
      motion: "zoom-in",
      minOverscan: 1.12,
    },
    {
      id: "ext-courtyard",
      category: "exterior",
      title: "Central Garden & Pavilion",
      imageSrc: "/assets/aistudio/12-min_50ac217c.jpg",
      imageRef: "/assets/aistudio/12-min_50ac217c.jpg",
      motion: "pan-right",
    },
    {
      id: "ext-pool",
      category: "exterior",
      title: "Leisure Pool & Clubhouse",
      imageSrc:
        "/assets/aistudio/Gemini_Generated_Image_96e4kp96e4kp96e4__2_-clean_76082d80.png",
      imageRef:
        "/assets/aistudio/Gemini_Generated_Image_96e4kp96e4kp96e4__2_-clean_76082d80.png",
      motion: "tilt-up",
      minOverscan: 1.12,
    },
    {
      id: "ext-sports",
      category: "exterior",
      title: "Sports Court & Skybridge",
      imageSrc: "/assets/aistudio/16-min_ebfd8a67.jpg",
      imageRef: "/assets/aistudio/16-min_ebfd8a67.jpg",
      motion: "pan-left",
    },
    {
      id: "ext-pavilion",
      category: "exterior",
      title: "Twilight Courtyard",
      imageSrc:
        "/assets/aistudio/Gemini_Generated_Image_96e4kp96e4kp96e4__3_-clean_0b98fbb9.png",
      imageRef:
        "/assets/aistudio/Gemini_Generated_Image_96e4kp96e4kp96e4__3_-clean_0b98fbb9.png",
      motion: "zoom-out",
      minOverscan: 1.12,
    },
    {
      id: "int-living-dining",
      category: "interior",
      title: "3 BHK Living & Dining",
      imageSrc: "/assets/aistudio/Home_2-min_0838fcde.jpg",
      imageRef: "/assets/aistudio/Home_2-min_0838fcde.jpg",
      motion: "pan-right",
    },
    {
      id: "int-lounge",
      category: "interior",
      title: "Warm Contemporary Lounge",
      imageSrc: "/assets/aistudio/DSC02365-min_ddd59719.jpg",
      imageRef: "/assets/aistudio/DSC02365-min_ddd59719.jpg",
      motion: "zoom-in",
    },
    {
      id: "int-balcony",
      category: "interior",
      title: "Sunset Balcony Retreat",
      imageSrc: "/assets/aistudio/DSC02416_sky_-min_2a80c879.jpg",
      imageRef: "/assets/aistudio/DSC02416_sky_-min_2a80c879.jpg",
      motion: "pan-left",
    },
  ],
  totalDurationSec: 20,
  introDurationSec: 3.0,
  outroDurationSec: 5.0,
  trimStartSec: 0,
  trimEndSec: 20,
  aspectRatio: "16:9",
  exportPresetId: "youtube-hd-16x9",
  bottomText: "Call: 9904033396 | @saivenrealty",
  outroLine1: "DM or call :9904033396",
  outroLine2: "www.saivenrealty.in | @saivenrealty.in",
  voiceoverScript: DEFAULT_VOICEOVER_SCRIPT,
  voiceName: "Kore",
  voiceTone: "excited",
  voicePlaybackRate: 1.12,
  voiceStartOffsetSec: 1.0,
  ambientMusicEnabled: true,
  ambientMusicVolume: 0.18,
  musicTrackId: "upbeat-promo",
  showSubtleCaptions: true,
  keepCornerLogoOnOutro: false,
};

export function createBlankProject(): WalkthroughProject {
  return {
    projectName: "New Property Project",
    brandName: "Your Brand Name",
    locationLine: "City · Prime Location",
    propertyTagline: "3 BHK Residences · Sale & Rent",
    logoSrc: null,
    logoRef: "",
    introImageSrc: null,
    introImageRef: "",
    outroImageSrc: null,
    outroImageRef: "",
    mediaItems: [],
    totalDurationSec: 20,
    introDurationSec: 3.0,
    outroDurationSec: 5.0,
    trimStartSec: 0,
    trimEndSec: 20,
    aspectRatio: "16:9",
    exportPresetId: "youtube-hd-16x9",
    bottomText: "Call: +91 00000 00000 | @yourbrand",
    outroLine1: "DM or call : +91 00000 00000",
    outroLine2: "www.yourwebsite.com | @yourbrand",
    voiceoverScript: "",
    voiceName: "Kore",
    voiceTone: "excited",
    voicePlaybackRate: 1.1,
    voiceStartOffsetSec: 1.0,
    ambientMusicEnabled: true,
    ambientMusicVolume: 0.18,
    musicTrackId: "upbeat-promo",
    showSubtleCaptions: true,
    keepCornerLogoOnOutro: false,
  };
}

const MOTION_CYCLE: CameraMotionPreset[] = [
  "zoom-in",
  "pan-right",
  "tilt-up",
  "pan-left",
  "zoom-out",
  "tilt-down",
];

function motionToVectors(preset: CameraMotionPreset) {
  switch (preset) {
    case "zoom-in":
      return {
        fromScale: 1.0,
        toScale: 1.1,
        fromPanX: 0,
        toPanX: 0,
        fromPanY: 0.06,
        toPanY: -0.05,
      };
    case "zoom-out":
      return {
        fromScale: 1.1,
        toScale: 1.01,
        fromPanX: 0,
        toPanX: 0,
        fromPanY: -0.05,
        toPanY: 0.06,
      };
    case "pan-right":
      return {
        fromScale: 1.04,
        toScale: 1.11,
        fromPanX: -0.24,
        toPanX: 0.24,
        fromPanY: 0.02,
        toPanY: -0.02,
      };
    case "pan-left":
      return {
        fromScale: 1.04,
        toScale: 1.11,
        fromPanX: 0.24,
        toPanX: -0.24,
        fromPanY: -0.02,
        toPanY: 0.02,
      };
    case "tilt-up":
      return {
        fromScale: 1.03,
        toScale: 1.1,
        fromPanX: 0,
        toPanX: 0,
        fromPanY: 0.18,
        toPanY: -0.12,
      };
    case "tilt-down":
      return {
        fromScale: 1.03,
        toScale: 1.1,
        fromPanX: 0,
        toPanX: 0,
        fromPanY: -0.14,
        toPanY: 0.14,
      };
  }
}

export function buildWalkthroughScenes(
  project: WalkthroughProject,
  motionSeed = 0
): WalkthroughScene[] {
  const total = Math.max(10, project.totalDurationSec);
  const introDur = Math.min(project.introDurationSec, total * 0.3);
  const outroDur = Math.min(project.outroDurationSec, total * 0.4);
  const middleTotal = Math.max(2, total - introDur - outroDur);

  const exteriors = project.mediaItems.filter((m) => m.category === "exterior");
  const interiors = project.mediaItems.filter((m) => m.category === "interior");
  const orderedMiddle = [...exteriors, ...interiors];

  const fallbackBackdrop =
    project.introImageSrc ||
    orderedMiddle[0]?.imageSrc ||
    project.outroImageSrc ||
    "";

  const scenes: WalkthroughScene[] = [
    {
      id: "intro-logo",
      category: "intro",
      chapterLabel: "Intro",
      title: project.brandName || "Animated Intro",
      subtitle: `${project.locationLine} · ${project.propertyTagline}`,
      imageSrc: project.introImageSrc || fallbackBackdrop,
      startSec: 0,
      endSec: introDur,
      fromScale: 1.0,
      toScale: 1.09,
      fromPanX: 0,
      toPanX: 0,
      fromPanY: 0.08,
      toPanY: -0.05,
    },
  ];

  if (orderedMiddle.length > 0) {
    const weights = orderedMiddle.map((item) =>
      item.category === "interior" ? 1.35 : 1.0
    );
    const weightSum = weights.reduce((acc, w) => acc + w, 0);

    let cursor = introDur;
    orderedMiddle.forEach((item, idx) => {
      const share = (weights[idx] / weightSum) * middleTotal;
      const isLast = idx === orderedMiddle.length - 1;
      const endSec = isLast ? introDur + middleTotal : cursor + share;
      const motionPreset =
        motionSeed === 0 && item.motion
          ? item.motion
          : MOTION_CYCLE[(idx + motionSeed) % MOTION_CYCLE.length];
      const vectors = motionToVectors(motionPreset);

      scenes.push({
        id: item.id,
        category: item.category,
        chapterLabel:
          item.category === "exterior"
            ? "Exterior Walkthrough"
            : "Interior Walkthrough",
        title:
          item.title ||
          (item.category === "exterior" ? "Exterior View" : "Interior View"),
        subtitle: project.projectName,
        imageSrc: item.imageSrc,
        startSec: cursor,
        endSec,
        ...vectors,
        minOverscan: item.minOverscan,
      });

      cursor = endSec;
    });
  } else {
    scenes.push({
      id: "empty-walkthrough-slot",
      category: "exterior",
      chapterLabel: "Property Walkthrough",
      title: project.projectName || "Upload Exterior & Interior Photos",
      subtitle: project.locationLine,
      imageSrc: fallbackBackdrop,
      startSec: introDur,
      endSec: introDur + middleTotal,
      fromScale: 1.0,
      toScale: 1.08,
      fromPanX: -0.1,
      toPanX: 0.1,
      fromPanY: 0,
      toPanY: 0,
    });
  }

  scenes.push({
    id: "outro-cta",
    category: "outro",
    chapterLabel: "Contact & Inquiry",
    title: project.brandName || "Contact End Frame",
    subtitle: project.propertyTagline,
    imageSrc: project.outroImageSrc || project.introImageSrc || fallbackBackdrop,
    startSec: introDur + middleTotal,
    endSec: total,
    fromScale: 1.04,
    toScale: 1.12,
    fromPanX: 0,
    toPanX: 0,
    fromPanY: 0.02,
    toPanY: -0.04,
  });

  return scenes;
}

export function getPreviewDimensions(aspectRatio: AspectRatioMode): {
  width: number;
  height: number;
} {
  if (aspectRatio === "9:16") return { width: 720, height: 1280 };
  if (aspectRatio === "1:1") return { width: 960, height: 960 };
  return { width: 1280, height: 720 };
}
