import * as WebBrowser from "expo-web-browser";
import { SITE } from "./api";
import { brand } from "./theme";

/** Opens a website page in a browser sheet inside the app (pages the app doesn't have natively yet). */
export const openWeb = (path: string) => WebBrowser.openBrowserAsync(SITE + path, { controlsColor: brand[600] }).catch(() => {});
