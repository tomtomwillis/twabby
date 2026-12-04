// TWABBY: always off. Feishin's updater would fetch Feishin's own releases and replace TWABBY.
export const disableAutoUpdates = () => true;

export const isMacOS = () => {
    return process.platform === 'darwin';
};

export const isWindows = () => {
    return process.platform === 'win32';
};

export const isLinux = () => {
    return process.platform === 'linux';
};
