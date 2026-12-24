import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

// The website's own faces, from the website's own files.
export const BRAND = "Shippori Mincho";
export const WORDMARK = "Nunito";
export const CAPTION = 'Georgia, "Times New Roman", serif';

void loadFont({ family: BRAND, url: staticFile("site/mincho-latin-normal-500-3.woff2"), weight: "500" });
void loadFont({ family: BRAND, url: staticFile("site/mincho-latin-normal-600-5.woff2"), weight: "600" });
void loadFont({ family: WORDMARK, url: staticFile("site/nunito-latin-normal-800-7.woff2"), weight: "800" });
