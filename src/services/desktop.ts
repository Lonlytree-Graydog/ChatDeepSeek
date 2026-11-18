export type DesktopAppInfo = ChatDesktopAppInfo

/** 浏览器预览时没有 Electron 桥，设置页会改为只读说明。 */
export const desktopBridge = () => window.chatDesktop
