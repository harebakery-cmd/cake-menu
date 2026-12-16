"use client";

import { ChangeEvent, CSSProperties, DragEvent, useEffect, useMemo, useRef, useState } from "react";

type SizeOption = { size: string; dimension: string; price: string };
type FeaturedOption = { size: string; price: string };
type StickerType = "none" | "soldout" | "season" | "new" | "best";
type Product = {
  id: string;
  name: string;
  image: string;
  infoText?: string;
  imageScale?: number;
  imageScaleV3?: boolean;
  imageScaleV4?: boolean;
  imageZoom?: number;
  imageWidth?: number;
  baseSize: string;
  basePrice: string;
  reservation: boolean;
  featuredOptions?: FeaturedOption[];
  options: SizeOption[];
  sticker?: StickerType;
  stickerImage?: string;
  icon?: string;
  iconImage?: string;
};
type TypeStyle = { size: number; color: string; weight: number };
type TypeKey = "name" | "base" | "reservation" | "details" | "productInfo" | "info" | "notice";
type StoreData = {
  id: string;
  name: string;
  title: string;
  logo: string;
  logoWidth: number;
  logoSizeV2?: boolean;
  headerOffset: number;
  contentOffset?: number;
  info: string;
  notice: string;
  twoTierEnabled: boolean;
  twoTierTitle: string;
  twoTierText: string;
  twoTierTitleSize: number;
  twoTierTextSize: number;
  twoTierImage: string;
  customIconSamples: string[];
  customStickerSamples: string[];
  products: Product[];
  styles: Record<TypeKey, TypeStyle>;
  lineHeight: number;
  paper: "a3" | "a4" | "a5";
  orientation: "portrait" | "landscape";
};

const STORAGE_KEY = "hare-cake-menu-stores-v1";
const EDITOR_DB_NAME = "hare-cake-menu-editor";
const EDITOR_DB_STORE = "menu";

function openEditorDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(EDITOR_DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(EDITOR_DB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readEditorStores(): Promise<StoreData[] | null> {
  const db = await openEditorDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(EDITOR_DB_STORE, "readonly");
      const request = transaction.objectStore(EDITOR_DB_STORE).get(STORAGE_KEY);
      let result: StoreData[] | null = null;
      request.onsuccess = () => { result = Array.isArray(request.result) ? request.result : null; };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function writeEditorStores(stores: StoreData[]): Promise<void> {
  const db = await openEditorDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(EDITOR_DB_STORE, "readwrite");
      transaction.objectStore(EDITOR_DB_STORE).put(stores, STORAGE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}
const PUBLIC_BASE = import.meta.env.BASE_URL || "/";
const publicAsset = (name: string) => `${PUBLIC_BASE.replace(/\/?$/, "/")}${name.replace(/^\//, "")}`;
const DEFAULT_LOGO = publicAsset("harehare-logo.png");
const GITHUB_IMAGE_BASE = "https://raw.githubusercontent.com/harebakery-cmd/cake-menu/main/public/images/";
const GITHUB_OWNER = "harebakery-cmd";
const GITHUB_REPO = "cake-menu";
const GITHUB_BRANCH = "main";
const PUBLIC_MENU_FILE = "docs/menu-data.json";
const SOURCE_MENU_FILE = "public/menu-data.json";
const GITHUB_TOKEN_SESSION_KEY = "hare-cake-menu-github-token";
const GITHUB_TOKEN_LOCAL_KEY = "hare-cake-menu-github-token-remembered";

function normalizeGithubImageUrl(value: string) {
  const trimmed = value.trim();
  const blob = trimmed.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+?)(?:\?.*)?$/);
  return blob ? `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}/${blob[4]}` : trimmed;
}

function remoteImageValue(value: string) {
  return /^(data:|blob:|\/)/i.test(value) ? "" : value;
}

async function uploadImageToGithub(token: string, fileName: string, dataUrl: string) {
  const path = `public/images/${fileName}`;
  const endpoint = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}`;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  let sha: string | undefined;
  const current = await fetch(`${endpoint}?ref=${GITHUB_BRANCH}`, { headers });
  if (current.ok) {
    const currentFile = await current.json();
    sha = currentFile.sha;
  } else if (current.status !== 404) {
    throw new Error(`GitHub 연결 오류 (${current.status})`);
  }

  const content = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const response = await fetch(endpoint, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `Update menu image: ${fileName}`,
      content,
      branch: GITHUB_BRANCH,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || `GitHub 업로드 오류 (${response.status})`);
  }
  return `${GITHUB_IMAGE_BASE}${fileName}?v=${Date.now()}`;
}
const stickerOptions: { value: StickerType; label: string }[] = [
  { value: "none", label: "없음" },
  { value: "soldout", label: "SOLD OUT" },
  { value: "season", label: "시즌 상품" },
  { value: "new", label: "NEW" },
  { value: "best", label: "BEST" },
];
const iconOptions = ["", "🍓", "🥭", "🫐", "🍫", "🍒", "🌿", "⭐"];

const defaultStyles: Record<TypeKey, TypeStyle> = {
  name: { size: 15, color: "#2b2927", weight: 800 },
  base: { size: 14, color: "#514b46", weight: 500 },
  reservation: { size: 12, color: "#a64f43", weight: 800 },
  details: { size: 12, color: "#514b46", weight: 500 },
  productInfo: { size: 10, color: "#c7362f", weight: 700 },
  info: { size: 11, color: "#2b2927", weight: 650 },
  notice: { size: 10, color: "#a04d43", weight: 700 },
};

const sampleProducts: Product[] = [
  {
    id: "season",
    name: "계절생크림",
    image: "",
    baseSize: "1호",
    basePrice: "29,000",
    reservation: true,
    featuredOptions: [{ size: "2호", price: "35,000" }],
    options: [
      { size: "3호", dimension: "21cm", price: "47,000" },
      { size: "4호", dimension: "24cm", price: "52,000" },
    ],
  },
  {
    id: "kirsch",
    name: "키리쉬",
    image: "",
    baseSize: "1호",
    basePrice: "28,000",
    reservation: true,
    featuredOptions: [{ size: "2호", price: "36,000" }],
    options: [
      { size: "3호", dimension: "21cm", price: "48,000" },
      { size: "4호", dimension: "24cm", price: "52,000" },
    ],
  },
  { id: "strawberry", name: "딸기밭", image: "", baseSize: "1호", basePrice: "43,000", reservation: false, options: [] },
  { id: "double", name: "쌀로만든 딸기밭", image: "", baseSize: "1호", basePrice: "39,000", reservation: false, options: [] },
  { id: "mango", name: "딸망밭", image: "", baseSize: "1호", basePrice: "43,000", reservation: false, options: [] },
  { id: "choco", name: "쇼콜라하트", image: "", baseSize: "1호", basePrice: "29,000", reservation: false, options: [] },
  { id: "blueberry", name: "블루베리", image: "", baseSize: "1호", basePrice: "32,000", reservation: false, options: [] },
];

const initialStore = (): StoreData => ({
  id: crypto.randomUUID(),
  name: "하레하레 둔산점",
  title: "하레,하레",
  logo: DEFAULT_LOGO,
  logoWidth: 75,
  logoSizeV2: true,
  headerOffset: -8,
  contentOffset: -22,
  info: "케이크 지름 : 1호(15cm), 2호(18cm), 3호(21cm)\n딸기밭 제품은 옆면에 생크림이 안들어가서 1호 사이즈보다 조금 더 작습니다.",
  notice: "딸기 비수기에는 제철 과일로 대체되고 있습니다.",
  twoTierEnabled: true,
  twoTierTitle: "2단 케이크 예약 안내",
  twoTierText: "3일 전에 예약 가능\n케이크 다리값 7,000원 추가\n생크림·키리쉬만 주문 가능",
  twoTierTitleSize: 12,
  twoTierTextSize: 9,
  twoTierImage: "",
  customIconSamples: [],
  customStickerSamples: [],
  products: sampleProducts.map((product, index) => ({ ...product, imageScale: index < 2 ? 0.5 : 1, imageScaleV3: true, imageScaleV4: true })),
  styles: defaultStyles,
  lineHeight: 1.25,
  paper: "a4",
  orientation: "portrait",
});

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const uid = () => crypto.randomUUID();
const normalizeStoreData = (item: StoreData): StoreData => ({
  ...item,
  paper: ["a3", "a4", "a5"].includes(item.paper) ? item.paper : "a4",
  orientation: item.orientation === "landscape" ? "landscape" : "portrait",
  logo: !item.logo || item.logo.endsWith("/harehare-wordmark.png") || item.logo === "/harehare-logo.png" ? DEFAULT_LOGO : item.logo,
  logoWidth: item.logoSizeV2 ? (item.logoWidth || 75) : Math.max(35, Math.round((item.logoWidth || 150) * 0.5)),
  logoSizeV2: true,
  headerOffset: Number.isFinite(item.headerOffset) ? item.headerOffset : -8,
  contentOffset: Number.isFinite(item.contentOffset) ? item.contentOffset : -22,
  twoTierEnabled: item.twoTierEnabled ?? true,
  twoTierTitle: item.twoTierTitle || "2단 케이크 예약 안내",
  twoTierText: item.twoTierText || "3일 전에 예약 가능\n케이크 다리값 7,000원 추가\n생크림·키리쉬만 주문 가능",
  twoTierTitleSize: item.twoTierTitleSize || 12,
  twoTierTextSize: item.twoTierTextSize || 9,
  twoTierImage: item.twoTierImage || "",
  customIconSamples: item.customIconSamples || [],
  customStickerSamples: item.customStickerSamples || [],
  lineHeight: item.lineHeight || 1.25,
  products: item.products.map((product, index) => ({
    ...product,
    imageScale: index >= 2 && !product.imageScaleV4 && (product.imageScale == null || [0.5, 0.75, 0.8].includes(product.imageScale))
      ? 1 : product.imageScale === 0.8 && !product.imageScaleV3 ? 0.5 : product.imageScale,
    imageScaleV3: true,
    imageScaleV4: true,
    infoText: product.infoText || "",
    featuredOptions: product.featuredOptions || [],
    options: product.options || [],
  })),
  styles: { ...defaultStyles, ...item.styles },
});
const processImageFile = async (file: File, callback: (data: string) => void | Promise<void>) => {
  if (!file.type.startsWith("image/")) {
    alert("JPG, PNG 또는 WebP 사진 파일을 넣어주세요.");
    return;
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = objectUrl;
    await image.decode();

    const maxSide = 1200;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const sourceCanvas = document.createElement("canvas");
    sourceCanvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    sourceCanvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
    if (!sourceContext) throw new Error("canvas");
    sourceContext.imageSmoothingEnabled = true;
    sourceContext.imageSmoothingQuality = "high";
    sourceContext.drawImage(image, 0, 0, sourceCanvas.width, sourceCanvas.height);

    const pixels = sourceContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height).data;
    const cornerIndexes = [
      0,
      (sourceCanvas.width - 1) * 4,
      (sourceCanvas.height - 1) * sourceCanvas.width * 4,
      (sourceCanvas.width * sourceCanvas.height - 1) * 4,
    ];
    const hasWhiteBackground = cornerIndexes.every((index) =>
      pixels[index + 3] > 245 && pixels[index] > 245 && pixels[index + 1] > 245 && pixels[index + 2] > 245
    );
    let left = sourceCanvas.width;
    let top = sourceCanvas.height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < sourceCanvas.height; y += 1) {
      for (let x = 0; x < sourceCanvas.width; x += 1) {
        const index = (y * sourceCanvas.width + x) * 4;
        const visible = pixels[index + 3] > 12;
        const notWhite = pixels[index] < 245 || pixels[index + 1] < 245 || pixels[index + 2] < 245;
        if (visible && (!hasWhiteBackground || notWhite)) {
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }
    }
    if (right < left || bottom < top) {
      left = 0;
      top = 0;
      right = sourceCanvas.width - 1;
      bottom = sourceCanvas.height - 1;
    }
    const padding = Math.round(Math.max(right - left, bottom - top) * 0.04);
    left = Math.max(0, left - padding);
    top = Math.max(0, top - padding);
    right = Math.min(sourceCanvas.width - 1, right + padding);
    bottom = Math.min(sourceCanvas.height - 1, bottom + padding);

    const cropWidth = Math.max(1, right - left + 1);
    const cropHeight = Math.max(1, bottom - top + 1);
    const canvas = document.createElement("canvas");
    canvas.width = cropWidth;
    canvas.height = cropHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(sourceCanvas, left, top, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);

    let quality = 0.9;
    let data = canvas.toDataURL("image/webp", quality);
    while (data.length * 0.75 > 450_000 && quality > 0.5) {
      quality -= 0.08;
      data = canvas.toDataURL("image/webp", quality);
    }
    await callback(data);
  } catch {
    alert("사진을 변환하지 못했습니다. JPG, PNG 또는 WebP 파일을 선택해 주세요.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};
const imageFile = async (event: ChangeEvent<HTMLInputElement>, callback: (data: string) => void | Promise<void>) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (file) await processImageFile(file, callback);
};
const sampleImageFile = async (event: ChangeEvent<HTMLInputElement>, callback: (data: string) => void | Promise<void>) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  await processImageFile(file, async (data) => {
    const image = new Image();
    image.decoding = "async";
    image.src = data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 96;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    const scale = Math.min(84 / image.naturalWidth, 84 / image.naturalHeight);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    context.drawImage(image, Math.round((96 - width) / 2), Math.round((96 - height) / 2), width, height);
    await callback(canvas.toDataURL("image/webp", 0.92));
  });
};

export default function Home() {
  const editorMode = typeof window !== "undefined" && /\/editor\/?$/.test(window.location.pathname);
  const [stores, setStores] = useState<StoreData[]>([]);
  const [publicError, setPublicError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [activeId, setActiveId] = useState("");
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<"menu" | "stores" | "type" | "print">("menu");
  const [selectedId, setSelectedId] = useState("");
  const [savedPulse, setSavedPulse] = useState(false);
  const [githubToken, setGithubToken] = useState("");
  const [githubTokenDraft, setGithubTokenDraft] = useState("");
  const [rememberGithubToken, setRememberGithubToken] = useState(false);
  const [githubUploadState, setGithubUploadState] = useState<"idle" | "uploading" | "success" | "error">("idle");
  const [githubUploadMessage, setGithubUploadMessage] = useState("");
  const [storageError, setStorageError] = useState("");
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editorMode) return;
    const rememberedToken = localStorage.getItem(GITHUB_TOKEN_LOCAL_KEY) || "";
    const sessionToken = sessionStorage.getItem(GITHUB_TOKEN_SESSION_KEY) || "";
    const token = rememberedToken || sessionToken;
    setGithubToken(token);
    setGithubTokenDraft(token);
    setRememberGithubToken(Boolean(rememberedToken));
  }, []);

  useEffect(() => {
    if (editorMode) {
      let cancelled = false;
      const loadEditor = async () => {
        let parsed: StoreData[] | null = null;
        try {
          parsed = await readEditorStores();
        } catch {
          // Keep the original browser data readable if IndexedDB is unavailable.
        }
        if (!parsed?.length) {
          try {
            const legacy = localStorage.getItem(STORAGE_KEY);
            const data = legacy ? JSON.parse(legacy) : null;
            parsed = Array.isArray(data) ? data : null;
          } catch {
            setStorageError("기존 메뉴판을 읽지 못했습니다. 브라우저 데이터를 지우지 말고 저장 파일을 확인해 주세요.");
            return;
          }
        }
        if (cancelled) return;
        const next = parsed?.length ? parsed.map((item) => normalizeStoreData(item)) : [initialStore()];
        setStores(next);
        setActiveId(next[0].id);
        setSelectedId(next[0].products[0]?.id || "");
        setReady(true);
      };
      void loadEditor();
      return () => { cancelled = true; };
    }
    fetch(`${publicAsset("menu-data.json")}?v=${Date.now()}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("아직 공개된 메뉴판이 없습니다.");
        const data = await response.json();
        if (!Array.isArray(data.stores) || !data.stores.length) throw new Error("아직 공개된 메뉴판이 없습니다.");
        const next = data.stores.map((item: StoreData) => normalizeStoreData(item));
        setStores(next);
        setActiveId(next[0].id);
      })
      .catch((error) => setPublicError(error instanceof Error ? error.message : "메뉴판을 불러오지 못했습니다."))
      .finally(() => setReady(true));
  }, [editorMode]);

  useEffect(() => {
    if (!editorMode || !ready || !stores.length) return;
    // Serialize writes so an older snapshot cannot overwrite a newer edit.
    saveQueue.current = saveQueue.current.catch(() => {}).then(async () => {
      try {
        await writeEditorStores(stores);
        // Remove the size-limited copy only after the new copy is safely committed.
        localStorage.removeItem(STORAGE_KEY);
        setStorageError("");
      } catch {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(stores));
          setStorageError("");
        } catch {
          setStorageError("브라우저 자동 저장에 실패했습니다. 점포에서 저장 파일을 내보낸 뒤 브라우저 저장 공간을 확인해 주세요.");
        }
      }
    });
  }, [stores, ready, editorMode]);

  const store = stores.find((item) => item.id === activeId) || stores[0];
  const product = store?.products.find((item) => item.id === selectedId) || store?.products[0];
  const landscape = store?.orientation === "landscape";
  const paper = store?.paper || "a4";
  const paperLabel = paper === "a5" ? "A5 재단" : paper.toUpperCase();
  const shortSide = paper === "a3" ? 297 : paper === "a5" ? 146 : 210;
  const longSide = paper === "a3" ? 420 : paper === "a5" ? 208 : 297;
  const sheetWidth = landscape ? longSide : shortSide;
  const sheetHeight = landscape ? shortSide : longSide;
  const printPaper = paper === "a5" ? "A4" : paper.toUpperCase();
  const printWidth = landscape ? (paper === "a3" ? 420 : 297) : (paper === "a3" ? 297 : 210);
  const printHeight = landscape ? (paper === "a3" ? 297 : 210) : (paper === "a3" ? 420 : 297);
  const designWidth = landscape ? (paper === "a5" ? 797 : 990) : (paper === "a5" ? 560 : 700);
  const printScale = sheetWidth * (96 / 25.4) / designWidth;
  const secondaryCount = Math.max(0, (store?.products.length || 0) - 2);
  const columns = landscape
    ? secondaryCount <= 4 ? 3 : secondaryCount <= 6 ? 4 : secondaryCount === 7 ? 3 : secondaryCount === 8 ? 5 : secondaryCount <= 10 ? 4 : 5
    : secondaryCount <= 4 ? Math.min(4, Math.max(2, secondaryCount)) : secondaryCount <= 6 || secondaryCount === 9 ? 3 : 4;
  const rows = secondaryCount ? Math.ceil(secondaryCount / columns) : 0;
  const centerLastRow = !landscape && secondaryCount > columns && columns === 3 ? secondaryCount % columns : 0;
  const landscapeRows = Math.max(1, Math.ceil((secondaryCount + (store?.twoTierEnabled ? 2 : 0)) / columns));

  const updateStore = (patch: Partial<StoreData>) => {
    setStores((current) => current.map((item) => item.id === activeId ? { ...item, ...patch } : item));
  };
  const updateProduct = (id: string, patch: Partial<Product>) => {
    updateStore({ products: store.products.map((item) => item.id === id ? { ...item, ...patch } : item) });
  };
  const updateSizeOption = (id: string, index: number, patch: Partial<SizeOption>) => {
    const current = store.products.find((item) => item.id === id);
    if (!current) return;
    updateProduct(id, { options: current.options.map((option, optionIndex) => optionIndex === index ? { ...option, ...patch } : option) });
  };
  const saveGithubConnection = async () => {
    const token = githubTokenDraft.trim();
    if (!token) {
      alert("GitHub 토큰을 입력해 주세요.");
      return;
    }
    setGithubUploadState("uploading");
    setGithubUploadMessage("연결 확인 중");
    try {
      const response = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
      if (!response.ok) throw new Error(`GitHub 연결 오류 (${response.status})`);
      if (rememberGithubToken) {
        localStorage.setItem(GITHUB_TOKEN_LOCAL_KEY, token);
        sessionStorage.removeItem(GITHUB_TOKEN_SESSION_KEY);
      } else {
        sessionStorage.setItem(GITHUB_TOKEN_SESSION_KEY, token);
        localStorage.removeItem(GITHUB_TOKEN_LOCAL_KEY);
      }
      setGithubToken(token);
      setGithubUploadState("success");
      setGithubUploadMessage("연결됨 · 사진 선택 시 자동 업로드");
    } catch (error) {
      setGithubUploadState("error");
      setGithubUploadMessage(error instanceof Error ? error.message : "GitHub 연결에 실패했습니다.");
    }
  };
  const disconnectGithub = () => {
    sessionStorage.removeItem(GITHUB_TOKEN_SESSION_KEY);
    localStorage.removeItem(GITHUB_TOKEN_LOCAL_KEY);
    setGithubToken("");
    setGithubTokenDraft("");
    setGithubUploadState("idle");
    setGithubUploadMessage("연결 해제됨");
  };
  const saveImage = async (data: string, fileName: string, applyImage: (image: string) => void) => {
    if (!githubToken) {
      applyImage(data);
      setGithubUploadState("idle");
      setGithubUploadMessage("GitHub 연결 전 · 이 브라우저에만 저장됨");
      return;
    }
    setGithubUploadState("uploading");
    setGithubUploadMessage(`${fileName} 자동 업로드 중`);
    try {
      const remoteUrl = await uploadImageToGithub(githubToken, fileName, data);
      // The large data URL never enters the editor state when upload succeeds.
      applyImage(remoteUrl);
      setGithubUploadState("success");
      setGithubUploadMessage(`${fileName} GitHub 업로드 완료`);
    } catch (error) {
      setGithubUploadState("error");
      setGithubUploadMessage(error instanceof Error ? error.message : "GitHub 업로드에 실패했습니다. 기존 사진은 유지됩니다.");
    }
  };
  const saveProductImage = async (data: string, productId: string) => {
    const storeId = store.id;
    const fileName = `product-${storeId}-${productId}.webp`;
    await saveImage(data, fileName, (image) => setStores((current) => current.map((item) =>
      item.id === storeId ? { ...item, products: item.products.map((entry) =>
        entry.id === productId ? { ...entry, image } : entry) } : item
    )));
  };
  const addCustomSample = async (event: ChangeEvent<HTMLInputElement>, kind: "icon" | "sticker", productId: string) => {
    const samples = kind === "icon" ? (store.customIconSamples || []) : (store.customStickerSamples || []);
    const fileName = `${kind}-sample-${String(samples.length + 1).padStart(2, "0")}.webp`;
    await sampleImageFile(event, (data) => saveImage(data, fileName, (image) => {
      const products = store.products.map((item) => item.id !== productId ? item : kind === "icon"
        ? { ...item, icon: "", iconImage: image }
        : { ...item, sticker: "none" as StickerType, stickerImage: image });
      updateStore(kind === "icon"
        ? { customIconSamples: [...samples, image], products }
        : { customStickerSamples: [...samples, image], products });
    }));
  };
  const saveNow = async () => {
    if (publishing) return;
    if (!githubToken) {
      setTab("stores");
      alert("공개 저장을 하려면 점포 저장에서 GitHub 사진 자동 업로드를 먼저 연결해 주세요.");
      return;
    }
    setPublishing(true);
    try {
      const data = JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), stores });
      const bytes = new TextEncoder().encode(data);
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      const content = btoa(binary);
      const headers = {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${githubToken}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      };
      const publishFile = async (path: string) => {
        const endpoint = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}`;
        const current = await fetch(`${endpoint}?ref=${GITHUB_BRANCH}`, { headers });
        if (!current.ok && current.status !== 404) throw new Error(`GitHub 연결 오류 (${current.status})`);
        const sha = current.ok ? (await current.json()).sha : undefined;
        const response = await fetch(endpoint, {
          method: "PUT",
          headers,
          body: JSON.stringify({
            message: `Publish cake menu: ${path}`,
            content,
            branch: GITHUB_BRANCH,
            ...(sha ? { sha } : {}),
          }),
        });
        if (!response.ok) {
          const error = await response.json().catch(() => null);
          throw new Error(error?.message || `공개 저장 오류 (${response.status})`);
        }
      };
      await publishFile(SOURCE_MENU_FILE);
      await publishFile(PUBLIC_MENU_FILE);
      setSavedPulse(true);
      window.setTimeout(() => setSavedPulse(false), 2000);
      alert("공개 메뉴판에 저장했습니다. 손님용 링크에서 확인해 주세요.");
    } catch (error) {
      alert(error instanceof Error ? error.message : "공개 저장에 실패했습니다.");
    } finally {
      setPublishing(false);
    }
  };
  const addStore = () => {
    const next = initialStore();
    next.name = `새 점포 ${stores.length + 1}`;
    next.products = clone(store.products);
    setStores((current) => [...current, next]);
    setActiveId(next.id);
    setSelectedId(next.products[0].id);
  };
  const deleteStore = () => {
    if (stores.length === 1) return alert("점포는 한 개 이상 있어야 합니다.");
    if (!confirm(`‘${store.name}’ 점포를 삭제할까요?`)) return;
    const next = stores.filter((item) => item.id !== store.id);
    setStores(next);
    setActiveId(next[0].id);
    setSelectedId(next[0].products[0]?.id || "");
  };
  const addProduct = () => {
    const next: Product = { id: uid(), name: "새 케이크", image: "", imageScale: 1, imageScaleV3: true, imageScaleV4: true, baseSize: "1호", basePrice: "0", reservation: false, featuredOptions: [], options: [], sticker: "none", icon: "" };
    updateStore({ products: [...store.products, next] });
    setSelectedId(next.id);
    setTab("menu");
  };
  const removeProduct = (id: string) => {
    if (store.products.length <= 2) return alert("메인 제품 2개는 반드시 유지해야 합니다.");
    if (store.products.findIndex((item) => item.id === id) < 2) return alert("메인 제품 2개는 삭제할 수 없습니다.");
    updateStore({ products: store.products.filter((item) => item.id !== id) });
    setSelectedId(store.products[0].id);
  };
  const moveProduct = (id: string, direction: -1 | 1) => {
    const index = store.products.findIndex((item) => item.id === id);
    const target = index + direction;
    if (target < 0 || target >= store.products.length) return;
    const next = [...store.products];
    [next[index], next[target]] = [next[target], next[index]];
    updateStore({ products: next });
  };
  const exportStores = () => {
    const blob = new Blob([JSON.stringify({ version: 1, stores }, null, 2)], { type: "application/json" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = `케이크-메뉴판-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  };
  const importStores = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.stores) || !data.stores.length) throw new Error();
      const imported = data.stores.map((item: StoreData) => normalizeStoreData(item));
      setStores(imported);
      setActiveId(imported[0].id);
      setSelectedId(imported[0].products?.[0]?.id || "");
      alert(`${imported.length}개 점포를 불러왔습니다.`);
    } catch {
      alert("올바른 메뉴판 저장 파일이 아닙니다.");
    }
    event.target.value = "";
  };

  const pageStyle = useMemo(() => ({
    "--menu-cols": columns,
    "--landscape-rows": landscapeRows,
    "--name-size": `${store?.styles.name.size || 15}px`,
    "--name-color": store?.styles.name.color,
    "--name-weight": store?.styles.name.weight,
    "--base-size": `${store?.styles.base.size || 14}px`,
    "--base-color": store?.styles.base.color,
    "--base-weight": store?.styles.base.weight,
    "--reservation-size": `${store?.styles.reservation.size || 12}px`,
    "--reservation-color": store?.styles.reservation.color,
    "--reservation-weight": store?.styles.reservation.weight,
    "--details-size": `${store?.styles.details.size || 12}px`,
    "--details-color": store?.styles.details.color,
    "--details-weight": store?.styles.details.weight,
    "--product-info-size": `${store?.styles.productInfo.size || 10}px`,
    "--product-info-color": store?.styles.productInfo.color,
    "--product-info-weight": store?.styles.productInfo.weight,
    "--info-size": `${store?.styles.info.size || 11}px`,
    "--info-color": store?.styles.info.color,
    "--info-weight": store?.styles.info.weight,
    "--notice-size": `${store?.styles.notice.size || 10}px`,
    "--notice-color": store?.styles.notice.color,
    "--notice-weight": store?.styles.notice.weight,
    "--logo-width": `${store?.logoWidth || 75}px`,
    "--header-offset": `${store?.headerOffset ?? -8}px`,
    "--content-offset": `${store?.contentOffset ?? -22}px`,
    "--tier-title-size": `${store?.twoTierTitleSize || 12}px`,
    "--tier-text-size": `${store?.twoTierTextSize || 9}px`,
    "--text-line-height": store?.lineHeight || 1.25,
    "--secondary-name-row": `${Math.ceil((store?.styles.name.size || 12) * (store?.lineHeight || 1.25))}px`,
    "--secondary-info-row": `${Math.ceil((store?.styles.productInfo.size || 8) * (store?.lineHeight || 1.25))}px`,
    "--secondary-base-row": `${Math.ceil((store?.styles.base.size || 11) * (store?.lineHeight || 1.25))}px`,
  } as CSSProperties), [columns, landscapeRows, store]);

  if (!ready) return <main className="loading">메뉴판을 준비하고 있어요…</main>;
  if (!store) return <main className="loading">{publicError || "아직 공개된 메뉴판이 없습니다."}</main>;

  const twoTierPanel = <div className="two-tier-panel">
    <div className="two-tier-image">
      {store.twoTierImage ? <img src={store.twoTierImage} alt="2단 케이크 안내" /> : <span>🎂<small>별도 사진 추가</small></span>}
    </div>
    <div className="two-tier-copy">
      <b>{store.twoTierTitle}</b>
      <p>{store.twoTierText}</p>
    </div>
  </div>;

  return (
    <main className={`app-shell ${editorMode ? "" : "public-view"}`}>
      <header className="topbar">
        <div className="brand-lockup">
          <span className="brand-mark">H</span>
          <span><strong>{editorMode ? "CAKE MENU STUDIO" : "하레하레 케이크 메뉴판"}</strong>{editorMode && <small>점포별 메뉴판 편집기</small>}</span>
        </div>
        <div className="store-switcher">
          <label htmlFor="store-select">점포</label>
          <select id="store-select" value={activeId} onChange={(event) => {
            setActiveId(event.target.value);
            const next = stores.find((item) => item.id === event.target.value);
            setSelectedId(next?.products[0]?.id || "");
          }}>
            {stores.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </div>
        {editorMode && <div className="top-actions">
          <span className={`save-state ${savedPulse ? "show" : ""}`}>공개 저장됨</span>
          <button className="button ghost" onClick={saveNow} disabled={publishing}>{publishing ? "공개 저장 중…" : "저장"}</button>
          <button className="button ink" onClick={() => window.print()}>인쇄하기</button>
          <a className="button ghost public-menu-link" href={PUBLIC_BASE} target="_blank" rel="noopener noreferrer">고객용 메뉴판 보기 ↗</a>
        </div>}
      </header>

      <section className="workspace">
        {editorMode && <aside className="panel left-panel">
          <nav className="tabs" aria-label="편집 메뉴">
            <button className={tab === "menu" ? "active" : ""} onClick={() => setTab("menu")}>메뉴</button>
            <button className={tab === "stores" ? "active" : ""} onClick={() => setTab("stores")}>점포</button>
            <button className={tab === "type" ? "active" : ""} onClick={() => setTab("type")}>폰트</button>
            <button className={tab === "print" ? "active" : ""} onClick={() => setTab("print")}>인쇄</button>
          </nav>

          {tab === "menu" && <div className="panel-body menu-panel">
            <details className="header-editor top-info-editor">
              <summary><span><b>상단 정보칸</b><small>메뉴판 왼쪽 위 안내 문구</small></span><i>편집</i></summary>
              <label className="field">기본 안내문
                <textarea rows={3} value={store.info} onChange={(event) => updateStore({ info: event.target.value })} />
              </label>
              <label className="field">강조 안내문
                <input value={store.notice} onChange={(event) => updateStore({ notice: event.target.value })} />
              </label>
            </details>
            <details className="header-editor two-tier-editor bottom-tool">
              <summary><span><b>맨 아래 2단 케이크 안내</b><small>메인 1과 같은 크기의 독립된 칸</small></span><i>편집</i></summary>
              <label className="check-row"><input type="checkbox" checked={store.twoTierEnabled} onChange={(event) => updateStore({ twoTierEnabled: event.target.checked })} /><span>2단 케이크 안내 표시</span></label>
              <label className="field">제목<input value={store.twoTierTitle} onChange={(event) => updateStore({ twoTierTitle: event.target.value })} /></label>
              <label className="field">설명<textarea rows={4} value={store.twoTierText} onChange={(event) => updateStore({ twoTierText: event.target.value })} /></label>
              <div className="header-style-row tier-font-sizes">
                <label>제목 글자 크기<input type="number" min="8" max="28" value={store.twoTierTitleSize || 12} onChange={(event) => updateStore({ twoTierTitleSize: Number(event.target.value) })} /></label>
                <label>설명 글자 크기<input type="number" min="7" max="22" value={store.twoTierTextSize || 9} onChange={(event) => updateStore({ twoTierTextSize: Number(event.target.value) })} /></label>
              </div>
              <div className="tier-source">
                <label className={store.twoTierImage ? "active" : ""}>
                  <input type="file" accept="image/*" onChange={(event) => imageFile(event, (data) => saveImage(data, "two-tier-cake.webp", (twoTierImage) => updateStore({ twoTierImage })))} />
                  {store.twoTierImage ? "2단 케이크 사진 바꾸기" : "2단 케이크 사진 올리기"}
                </label>
              </div>
              <label className="field github-image-field">GitHub 2단 케이크 이미지 주소
                <input value={remoteImageValue(store.twoTierImage)} onChange={(event) => updateStore({ twoTierImage: event.target.value })} onBlur={(event) => updateStore({ twoTierImage: normalizeGithubImageUrl(event.target.value) })} placeholder={`${GITHUB_IMAGE_BASE}two-tier-cake.png`} />
              </label>
            </details>
            <div className="section-heading"><span><b>상품 목록</b><small>첫 2개는 메인으로 고정됩니다</small></span><button className="mini-add" onClick={addProduct}>+ 상품</button></div>
            <div className="product-list">
              {store.products.map((item, index) => <button key={item.id} className={`product-row ${selectedId === item.id ? "selected" : ""}`} onClick={() => setSelectedId(item.id)}>
                <span className="product-thumb">{item.image ? <img src={item.image} alt="" /> : <i>🍰</i>}</span>
                <span className="product-row-copy"><b>{item.name}</b><small>{index < 2 ? `메인 ${index + 1}` : `${item.baseSize} · ${item.basePrice}원`}</small></span>
                <span className="row-index">{String(index + 1).padStart(2, "0")}</span>
              </button>)}
            </div>

            {product && <div className="editor">
              <div className="editor-title"><b>상품 편집</b><span>{store.products.findIndex((item) => item.id === product.id) < 2 ? "메인 상품" : "일반 상품"}</span></div>
              <label className="field">제품명<input value={product.name} onChange={(event) => updateProduct(product.id, { name: event.target.value })} /></label>
              <div className="two-fields">
                <label className="field">대표 호수<input value={product.baseSize} onChange={(event) => updateProduct(product.id, { baseSize: event.target.value })} /></label>
                <label className="field">대표 가격<input value={product.basePrice} onChange={(event) => updateProduct(product.id, { basePrice: event.target.value.replace(/[^0-9,]/g, "") })} /></label>
              </div>
              {store.products.findIndex((item) => item.id === product.id) < 2 && <div className="repeat-field"><label className="field">대표 호수 추가 <small>예약 문구 위에 표시 · 한 줄에 호수 | 가격</small>
                <textarea rows={2} value={(product.featuredOptions || []).map((option) => option.size || option.price ? `${option.size} | ${option.price}` : "").join("\n")} onChange={(event) => updateProduct(product.id, {
                  featuredOptions: event.target.value.split("\n").map((line) => {
                    const [size = "", price = ""] = line.split("|").map((part) => part.trim());
                    return { size, price };
                  }),
                })} onBlur={() => updateProduct(product.id, { featuredOptions: (product.featuredOptions || []).filter((option) => option.size || option.price) })} placeholder={"2호 | 35,000"} />
              </label><button type="button" className="inline-add" onClick={() => updateProduct(product.id, { featuredOptions: [...(product.featuredOptions || []), { size: "", price: "" }] })}>＋ 대표 호수 한 줄 추가</button></div>}
              <label
                className="upload-card"
                onDragOver={(event: DragEvent<HTMLLabelElement>) => {
                  event.preventDefault();
                  event.currentTarget.classList.add("dragging");
                }}
                onDragLeave={(event: DragEvent<HTMLLabelElement>) => event.currentTarget.classList.remove("dragging")}
                onDrop={(event: DragEvent<HTMLLabelElement>) => {
                  event.preventDefault();
                  event.currentTarget.classList.remove("dragging");
                  const file = event.dataTransfer.files?.[0];
                  if (file) void processImageFile(file, (data) => saveProductImage(data, product.id));
                }}
              >
                <input type="file" accept="image/*" onChange={(event) => imageFile(event, (data) => saveProductImage(data, product.id))} />
                <span className="upload-preview">{product.image ? <img src={product.image} alt={`${product.name} 미리보기`} /> : <i>＋</i>}</span>
                <span><b>{product.image ? "사진 바꾸기" : "제품 사진 올리기"}</b><small>{githubToken ? "클릭 또는 드래그 · 자동 축소 후 GitHub 업로드" : "클릭 또는 드래그 · GitHub 연결 시 자동 업로드"}</small></span>
              </label>
              {githubUploadMessage && <p className={`github-upload-status ${githubUploadState}`}>{githubUploadState === "uploading" ? "● " : githubUploadState === "success" ? "✓ " : githubUploadState === "error" ? "! " : ""}{githubUploadMessage}</p>}
              <label className="field github-image-field">GitHub 제품 이미지 주소
                <input value={remoteImageValue(product.image)} onChange={(event) => updateProduct(product.id, { image: event.target.value })} onBlur={(event) => updateProduct(product.id, { image: normalizeGithubImageUrl(event.target.value) })} placeholder={`${GITHUB_IMAGE_BASE}product-name.png`} />
                <small>GitHub의 파일 링크를 붙여 넣어도 자동으로 실제 이미지 주소로 바뀝니다.</small>
              </label>
              <div className="photo-ratio-controls">
                <label className="photo-ratio-control">
                  <span>사진 크기 <b>{Math.round(getProductImageScale(product) * 100)}%</b></span>
                  <input type="range" min="0.25" max="1.5" step="0.05" value={getProductImageScale(product)} onChange={(event) => updateProduct(product.id, { imageScale: Number(event.target.value), imageScaleV3: true, imageScaleV4: true })} />
                </label>
                <button type="button" onClick={() => updateProduct(product.id, { imageScale: store.products.findIndex((item) => item.id === product.id) < 2 ? 0.5 : 1, imageScaleV3: true, imageScaleV4: true })}>{store.products.findIndex((item) => item.id === product.id) < 2 ? "50%" : "100%"}로 초기화</button>
              </div>
              {store.products.findIndex((item) => item.id === product.id) >= 2 && <div className="product-info-editor">
                <label className="field">제품 정보 문구
                  <input value={product.infoText || ""} onChange={(event) => updateProduct(product.id, { infoText: event.target.value })} placeholder="예: 딸기 비수기에는 제철 과일로 변경" />
                  <small>메뉴 3번부터 제품명과 호수·가격 사이에 표시됩니다.</small>
                </label>
              </div>}
              <label className="check-row"><input type="checkbox" checked={product.reservation} onChange={(event) => updateProduct(product.id, { reservation: event.target.checked })} /><span>예약 주문만 가능</span></label>
              <div className="repeat-field">
                <div className="repeat-label">추가 규격 <small>2호부터도 입력 가능 · 표시 순서대로 추가</small></div>
                <div className="size-table" role="group" aria-label="추가 규격">
                  <div className="size-table-head"><span>호</span><span>cm</span><span>가격</span><span aria-hidden="true" /></div>
                  {product.options.map((option, index) => <div className="size-table-row" key={index}>
                    <input aria-label={`추가 규격 ${index + 1} 호수`} value={option.size} onChange={(event) => updateSizeOption(product.id, index, { size: event.target.value })} placeholder="2호" />
                    <input aria-label={`추가 규격 ${index + 1} cm`} value={option.dimension} onChange={(event) => updateSizeOption(product.id, index, { dimension: event.target.value })} placeholder="18cm" />
                    <input aria-label={`추가 규격 ${index + 1} 가격`} inputMode="numeric" value={option.price} onChange={(event) => updateSizeOption(product.id, index, { price: event.target.value.replace(/[^0-9,]/g, "") })} placeholder="35,000" />
                    <button type="button" aria-label={`추가 규격 ${index + 1} 삭제`} onClick={() => updateProduct(product.id, { options: product.options.filter((_, optionIndex) => optionIndex !== index) })}>×</button>
                  </div>)}
                </div>
                <button type="button" className="inline-add" onClick={() => updateProduct(product.id, { options: [...product.options, { size: "", dimension: "", price: "" }] })}>＋ 규격 추가</button>
              </div>
              <details className="header-editor sticker-editor bottom-tool">
                <summary><span><b>아이콘 · 스티커</b><small>선택 상품 사진 위에 표시</small></span><i>편집</i></summary>
                <span className="picker-label">스티커</span>
                <div className="sticker-picker">
                  {stickerOptions.map((option) => <button type="button" key={option.value} className={!product.stickerImage && (product.sticker || "none") === option.value ? `active ${option.value}` : option.value} onClick={() => updateProduct(product.id, { sticker: option.value, stickerImage: "" })}>{option.label}</button>)}
                  {(store.customStickerSamples || []).map((sample, index) => <button type="button" key={`${sample}-${index}`} className={`sample-picker ${product.stickerImage === sample ? "active" : ""}`} onClick={() => updateProduct(product.id, { sticker: "none", stickerImage: sample })}><img src={sample} alt={`사용자 스티커 ${index + 1}`} /></button>)}
                </div>
                <label className="sample-upload-button">＋ 스티커 이미지 추가 <small>96 × 96px 자동 규격</small><input type="file" accept="image/*" onChange={(event) => addCustomSample(event, "sticker", product.id)} /></label>
                <span className="picker-label">아이콘</span>
                <div className="icon-picker">
                  {iconOptions.map((icon, index) => <button type="button" key={`${icon}-${index}`} className={!product.iconImage && (product.icon || "") === icon ? "active" : ""} onClick={() => updateProduct(product.id, { icon, iconImage: "" })}>{icon || "없음"}</button>)}
                  {(store.customIconSamples || []).map((sample, index) => <button type="button" key={`${sample}-${index}`} className={`sample-picker ${product.iconImage === sample ? "active" : ""}`} onClick={() => updateProduct(product.id, { icon: "", iconImage: sample })}><img src={sample} alt={`사용자 아이콘 ${index + 1}`} /></button>)}
                </div>
                <label className="sample-upload-button">＋ 아이콘 이미지 추가 <small>96 × 96px 자동 규격</small><input type="file" accept="image/*" onChange={(event) => addCustomSample(event, "icon", product.id)} /></label>
              </details>
              <div className="quick-type">
                <div className="quick-type-head">
                  <span><b>제품 글자 빠른 설정</b><small>전체 상품에 공통 적용</small></span>
                  <button type="button" onClick={() => setTab("type")}>상세 글자 설정 →</button>
                </div>
                <div className="quick-type-row">
                  <span>제품명</span>
                  <label>크기<input type="number" min="9" max="28" value={store.styles.name.size} onChange={(event) => updateStore({ styles: { ...store.styles, name: { ...store.styles.name, size: Number(event.target.value) } } })} /></label>
                  <label>색상<input type="color" value={store.styles.name.color} onChange={(event) => updateStore({ styles: { ...store.styles, name: { ...store.styles.name, color: event.target.value } } })} /></label>
                </div>
                <div className="quick-type-row">
                  <span>호수 · 가격</span>
                  <label>크기<input type="number" min="9" max="28" value={store.styles.base.size} onChange={(event) => updateStore({ styles: { ...store.styles, base: { ...store.styles.base, size: Number(event.target.value) } } })} /></label>
                  <label>색상<input type="color" value={store.styles.base.color} onChange={(event) => updateStore({ styles: { ...store.styles, base: { ...store.styles.base, color: event.target.value } } })} /></label>
                </div>
              </div>
              <div className="editor-actions">
                <button onClick={() => moveProduct(product.id, -1)}>↑ 위로</button>
                <button onClick={() => moveProduct(product.id, 1)}>↓ 아래로</button>
                <button className="danger" onClick={() => removeProduct(product.id)}>삭제</button>
              </div>
            </div>}
          </div>}

          {tab === "stores" && <div className="panel-body">
            <div className="section-heading"><span><b>점포별 저장</b><small>점포마다 메뉴가 따로 보관됩니다</small></span></div>
            <label className="field">점포명<input value={store.name} onChange={(event) => updateStore({ name: event.target.value })} /></label>
            <details className="header-editor store-logo-editor">
              <summary><span><b>한글 로고</b><small>작은 기본 크기 · 가로세로 정비례 조절</small></span><i>편집</i></summary>
              <div className="store-logo-preview">
                {store.logo ? <img src={store.logo} alt="현재 한글 로고 미리보기" /> : <span>로고 없음</span>}
              </div>
              <div className="store-logo-actions">
                <button type="button" onClick={() => updateStore({ logo: DEFAULT_LOGO, logoWidth: 75, logoSizeV2: true })}>기본 한글 로고 사용</button>
                <label>로고 사진 바꾸기
                  <input type="file" accept="image/*" onChange={(event) => imageFile(event, (data) => saveImage(data, "logo.webp", (logo) => updateStore({ logo })))} />
                </label>
              </div>
              <label className="logo-width-control store-logo-size">
                <span>로고 크기 <b>{store.logoWidth || 75}px</b></span>
                <input type="range" min="20" max="260" step="1" value={store.logoWidth || 75} onChange={(event) => updateStore({ logoWidth: Number(event.target.value), logoSizeV2: true })} />
                <small>원본의 가로·세로 비율을 유지한 채 작게 또는 크게 조절됩니다.</small>
              </label>
              <label className="field github-image-field">GitHub 로고 이미지 주소
                <input value={remoteImageValue(store.logo)} onChange={(event) => updateStore({ logo: event.target.value })} onBlur={(event) => updateStore({ logo: normalizeGithubImageUrl(event.target.value) || DEFAULT_LOGO })} placeholder={`${GITHUB_IMAGE_BASE}logo.png`} />
                <small>공개 저장소의 이미지 주소를 넣으면 다른 PC에서도 자동 표시됩니다.</small>
              </label>
            </details>
            <div className="store-list">
              {stores.map((item) => <button key={item.id} className={item.id === activeId ? "active" : ""} onClick={() => { setActiveId(item.id); setSelectedId(item.products[0]?.id || ""); }}>
                <span>{item.name}</span><small>{item.products.length}개 상품</small>
              </button>)}
            </div>
            <div className="stack-actions">
              <button className="button warm" onClick={addStore}>＋ 새 점포 만들기</button>
              <button className="button ghost" onClick={exportStores}>저장 파일 내보내기</button>
              <button className="button ghost" onClick={() => importRef.current?.click()}>저장 파일 불러오기</button>
              <button className="text-danger" onClick={deleteStore}>현재 점포 삭제</button>
            </div>
            <input ref={importRef} hidden type="file" accept=".json,application/json" onChange={importStores} />
            <p className="helper">자동 저장은 현재 브라우저에 보관됩니다. 다른 컴퓨터로 옮길 때는 저장 파일을 내보내세요.</p>
            {storageError && <p className="helper" role="alert">{storageError} <button type="button" onClick={exportStores}>저장 파일 내보내기</button></p>}
            <details className="github-connect-card" open={!githubToken}>
              <summary>
                <span><b>GitHub 사진 자동 업로드</b><small>{githubToken ? "연결됨 · 사진 선택만 하면 자동 등록" : "처음 한 번만 업로드 권한 연결"}</small></span>
                <i>{githubToken ? "연결됨" : "설정"}</i>
              </summary>
              <p>사진을 선택하면 자동 축소한 뒤 <code>public/images</code>에 올리고 메뉴판 주소도 자동으로 바꿉니다.</p>
              <label className="field">GitHub 토큰
                <input type="password" autoComplete="off" value={githubTokenDraft} onChange={(event) => setGithubTokenDraft(event.target.value)} placeholder="github_pat_..." />
                <small>cake-menu 저장소의 Contents 읽기·쓰기 권한만 사용하세요.</small>
              </label>
              <label className="check-row github-remember-check"><input type="checkbox" checked={rememberGithubToken} onChange={(event) => setRememberGithubToken(event.target.checked)} /><span>이 PC에서 연결 유지</span><small>개인 PC에서만 선택하세요</small></label>
              <div className="github-connect-actions">
                <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">토큰 만들기</a>
                <button type="button" onClick={saveGithubConnection}>연결 확인</button>
                {githubToken && <button type="button" className="disconnect" onClick={disconnectGithub}>연결 해제</button>}
              </div>
              {githubUploadMessage && <p className={`github-upload-status ${githubUploadState}`}>{githubUploadState === "uploading" ? "● " : githubUploadState === "success" ? "✓ " : githubUploadState === "error" ? "! " : ""}{githubUploadMessage}</p>}
            </details>
          </div>}

          {tab === "type" && <div className="panel-body">
            <div className="section-heading"><span><b>글자 스타일</b><small>기본 글꼴은 Pretendard입니다</small></span></div>
            <label className="line-height-control">
              <span>전체 글자 줄 간격 <b>{(store.lineHeight || 1.25).toFixed(2)}</b></span>
              <input type="range" min="0.9" max="1.8" step="0.05" value={store.lineHeight || 1.25} onChange={(event) => updateStore({ lineHeight: Number(event.target.value) })} />
            </label>
            {([
              ["name", "제품명"],
              ["base", "대표 호수 · 가격"],
              ["reservation", "예약주문 문구"],
              ["details", "호수 · 치수 · 가격"],
              ["productInfo", "메뉴 3번부터 정보 문구"],
              ["info", "상단 기본 안내문"],
              ["notice", "상단 강조 안내문"],
            ] as [TypeKey, string][]).map(([key, label]) => <div className="type-control" key={key}>
              <b>{label}</b>
              <div className="type-grid">
                <label>크기<input type="number" min="9" max="28" value={store.styles[key].size} onChange={(event) => updateStore({ styles: { ...store.styles, [key]: { ...store.styles[key], size: Number(event.target.value) } } })} /></label>
                <label>굵기<select value={store.styles[key].weight} onChange={(event) => updateStore({ styles: { ...store.styles, [key]: { ...store.styles[key], weight: Number(event.target.value) } } })}><option value="400">보통</option><option value="500">중간</option><option value="700">굵게</option><option value="800">아주 굵게</option></select></label>
                <label>색상<span className="color-control"><input type="color" value={store.styles[key].color} onChange={(event) => updateStore({ styles: { ...store.styles, [key]: { ...store.styles[key], color: event.target.value } } })} /><code>{store.styles[key].color}</code></span></label>
              </div>
            </div>)}
          </div>}

          {tab === "print" && <div className="panel-body">
            <div className="section-heading"><span><b>인쇄 설정</b><small>인쇄 전 미리보기를 확인하세요</small></span></div>
            <div className="paper-options">
              {(["a3", "a4", "a5"] as const).map((size) => <button key={size} aria-pressed={store.paper === size} className={store.paper === size ? "active" : ""} onClick={() => updateStore({ paper: size })}><span className={`paper-icon ${size}`} /><b>{size === "a5" ? "A5 재단" : size.toUpperCase()}</b><small>{size === "a3" ? "297 × 420mm" : size === "a4" ? "210 × 297mm" : "146 × 208mm"}</small></button>)}
            </div>
            <div className="print-direction-label">인쇄 방향</div>
            <div className="orientation-options">
              <button aria-pressed={!landscape} className={!landscape ? "active" : ""} onClick={() => updateStore({ orientation: "portrait" })}><span className="direction-icon" />세로</button>
              <button aria-pressed={landscape} className={landscape ? "active" : ""} onClick={() => updateStore({ orientation: "landscape" })}><span className="direction-icon landscape" />가로</button>
            </div>
            <div className="print-note">
              <b>{paperLabel} · {landscape ? "가로" : "세로"} · {sheetWidth} × {sheetHeight}mm</b>
              <p>{paper === "a5" ? "A4 용지 가운데에 재단선과 함께 인쇄됩니다. 재단 후 크기는 " + sheetWidth + " × " + sheetHeight + "mm입니다." : paperLabel + " 용지 크기에 맞춰 메뉴판이 인쇄됩니다."}</p>
            </div>
            <details className="header-editor print-layout-editor">
              <summary><span><b>배치 위치</b><small>상단 정보와 메뉴 본문 조절</small></span><i>편집</i></summary>
              <label className="logo-width-control">
                <span>로고·정보칸 세로 위치 <b>{store.headerOffset ?? -8}px</b></span>
                <input type="range" min="-22" max="24" step="1" value={store.headerOffset ?? -8} onChange={(event) => updateStore({ headerOffset: Number(event.target.value) })} />
              </label>
              <label className="logo-width-control">
                <span>메뉴 본문 세로 위치 <b>{store.contentOffset ?? -22}px</b></span>
                <input type="range" min="-40" max="10" step="1" value={store.contentOffset ?? -22} onChange={(event) => updateStore({ contentOffset: Number(event.target.value) })} />
                <small>로고부터 2단 케이크 안내까지만 이동합니다. 하단 선과 점포명은 고정됩니다.</small>
              </label>
            </details>
            <button className="button ink full" onClick={() => window.print()}>인쇄 미리보기 열기</button>
            <p className="helper">인쇄 창에서 용지는 {printPaper}, 방향은 {landscape ? "가로" : "세로"}, 배율은 100%, 여백은 없음, 배경 그래픽은 켜짐으로 설정해 주세요.</p>
          </div>}
        </aside>}

        <section className="preview-stage">
          {editorMode && <div className="preview-toolbar">
            <span><i className="live-dot" /> 실시간 미리보기</span>
            <span>자동 배치 <b>{columns}열 × {rows}행</b></span>
            <span>{paperLabel} · {landscape ? "가로" : "세로"} · {sheetWidth} × {sheetHeight}mm</span>
          </div>}
          <style>{`@page { size: ${printPaper} ${store.orientation}; margin: 0; }`}</style>
          <div className={`print-sheet ${store.paper} ${store.orientation}`} style={{ "--print-width": `${printWidth}mm`, "--print-height": `${printHeight}mm`, "--print-scale": printScale } as CSSProperties}>
            <article className={`menu-page paper-${store.paper} orientation-${store.orientation}`} style={pageStyle}>
              <div className="crop corner-tl" /><div className="crop corner-tr" /><div className="crop corner-bl" /><div className="crop corner-br" />
              <div className="menu-border">
                <header className="menu-header">
                  <label className="logo-space">
                    <input type="file" accept="image/*" onChange={(event) => imageFile(event, (data) => saveImage(data, "logo.webp", (logo) => updateStore({ logo })))} />
                    {store.logo ? <img src={store.logo} alt="점포 로고" /> : <span><b>{store.title}</b><small>로고 공간 · 클릭하여 업로드</small></span>}
                  </label>
                  <textarea className="info-input" value={store.info} onChange={(event) => updateStore({ info: event.target.value })} aria-label="상단 안내 정보" readOnly={!editorMode} />
                  <input className="notice-input" value={store.notice} onChange={(event) => updateStore({ notice: event.target.value })} aria-label="강조 안내문" readOnly={!editorMode} />
                </header>
                <section className="product-area">
                  <div className="main-products">
                    {store.products.slice(0, 2).map((item) => <MenuProduct key={item.id} product={item} main selected={editorMode && selectedId === item.id} onSelect={() => { if (editorMode) { setSelectedId(item.id); setTab("menu"); } }} />)}
                  </div>
                  <div className={`secondary-products ${landscape && store.twoTierEnabled && columns === 4 && secondaryCount % columns === 1 ? "expand-last-product" : ""} ${centerLastRow === 1 ? "center-last-one" : centerLastRow === 2 ? "center-last-two" : ""}`}>
                    {store.products.slice(2).map((item) => <MenuProduct key={item.id} product={item} selected={editorMode && selectedId === item.id} onSelect={() => { if (editorMode) { setSelectedId(item.id); setTab("menu"); } }} />)}
                    {landscape && store.twoTierEnabled && twoTierPanel}
                  </div>
                  {!landscape && store.twoTierEnabled && twoTierPanel}
                </section>
                <footer><span>HARE,HARE CAKE MENU</span><span>{store.name}</span></footer>
              </div>
            </article>
          </div>
        </section>
      </section>
    </main>
  );
}

function getProductImageScale(product: Product) {
  const legacyScale = product.imageZoom === product.imageWidth ? product.imageZoom : undefined;
  return Math.min(1.5, Math.max(0.25, product.imageScale ?? legacyScale ?? 0.5));
}

function MenuProduct({ product, main = false, selected, onSelect }: { product: Product; main?: boolean; selected: boolean; onSelect: () => void }) {
  const imageScale = getProductImageScale(product);
  return <button className={`menu-product ${main ? "main-product" : ""} ${selected ? "editing" : ""}`} style={{
    "--image-scale": imageScale,
  } as CSSProperties} onClick={onSelect}>
      <div className="cake-image">
        {product.image ? <img src={product.image} alt={product.name} /> : <span className="cake-placeholder" aria-label="사진 미등록" />}
        {product.iconImage ? <span className="product-icon custom-visual" aria-hidden="true"><img src={product.iconImage} alt="" /></span> : product.icon && <span className="product-icon" aria-hidden="true">{product.icon}</span>}
        {product.stickerImage ? <span className="product-sticker custom-visual" aria-hidden="true"><img src={product.stickerImage} alt="" /></span> : product.sticker && product.sticker !== "none" && <span className={`product-sticker ${product.sticker}`}>{stickerOptions.find((item) => item.value === product.sticker)?.label}</span>}
      </div>
      <div className="product-copy">
        <b className="product-name">{product.name}</b>
        {!main && product.infoText && <span className="product-info-line">{product.infoText}</span>}
        <span className="base-line">{product.baseSize} <strong>{product.basePrice}</strong></span>
      {main && (product.featuredOptions || []).filter((option) => option.size || option.price).map((option, index) => <span className="base-line featured-line" key={`${option.size}-${index}`}>{option.size} <strong>{option.price}</strong></span>)}
      {product.reservation && <em>*예약 주문만 가능*</em>}
      {product.options.filter((option) => option.size || option.dimension || option.price).map((option, index) => <span className="option-line" key={`${option.size}-${index}`}><b>{option.size}</b>{option.dimension && <i>({option.dimension})</i>} <strong>{option.price}</strong></span>)}
    </div>
  </button>;
}
