const SAVE_KEY = 'abyss-chronicle:save:v1';

/** 브라우저 localStorage에 직렬화된 게임 상태를 저장합니다. */
export function saveRunToBrowser(serialized: string): boolean {
  try {
    window.localStorage.setItem(SAVE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

/** 브라우저 localStorage에서 저장된 게임 상태를 읽어옵니다. */
export function loadRunFromBrowser(): string | null {
  try {
    return window.localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
}

/** 저장된 게임 데이터를 삭제합니다. */
export function clearSavedRun(): void {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // 무시
  }
}
