import { rankNearby, type Search } from "./relocation.ts";
self.onmessage = ({ data }: MessageEvent<Search>) =>
  self.postMessage(rankNearby(data));
