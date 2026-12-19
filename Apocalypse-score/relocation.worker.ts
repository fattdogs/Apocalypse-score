import { rankNearby, type Search } from "./relocation";
self.onmessage = ({ data }: MessageEvent<Search>) =>
  self.postMessage(rankNearby(data));
