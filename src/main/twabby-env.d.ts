// electron-vite: `import workerPath from './worker?modulePath'` builds the file as its own
// entry and gives back its path, for `new Worker(workerPath)`.
declare module '*?modulePath' {
    const modulePath: string;
    export default modulePath;
}
