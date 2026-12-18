export {};
declare global {
  interface Window {
    __MANUS_CONFIG__?: {
      projectId: string;
      oauthPortalUrl: string;
      apiUrl: string;
      apiBrowserKey: string;
    };
    __MANUS_CONFIG_READY__?: Promise<void>;
  }
}
