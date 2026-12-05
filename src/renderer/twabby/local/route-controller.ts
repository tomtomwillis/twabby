import { allController, TWABBY_ALL_SERVER_ID } from '/@/renderer/twabby/all/all-controller';
import { localController } from '/@/renderer/twabby/local/local-controller';
import { TWABBY_LOCAL_SERVER_ID } from '/@/shared/types/twabby-local';

/**
 * Wraps Feishin's controller: calls for the local library's serverId go to the TWABBY local
 * adapter, calls for "All" to the merge adapter (which calls back into this controller for each
 * library), everything else is untouched. Unsupported endpoints fail with a clear message.
 */
export const withTwabbyLocal = <T extends object>(controller: T): T => {
    const routed: T = new Proxy(controller, {
        get(target, key, receiver) {
            const original = Reflect.get(target, key, receiver);
            if (typeof original !== 'function') return original;

            return (...args: unknown[]) => {
                const first = args[0] as undefined | { apiClientProps?: { serverId?: string } };
                const serverId = first?.apiClientProps?.serverId;
                if (serverId === TWABBY_ALL_SERVER_ID) {
                    const fn = allController[key as string];
                    if (!fn) {
                        return Promise.reject(
                            new Error(`"${String(key)}" isn't available in All - pick a library.`),
                        );
                    }
                    return fn(args[0] as never, routed as unknown as Record<string, unknown>);
                }
                if (serverId !== TWABBY_LOCAL_SERVER_ID) return original.apply(target, args);
                const fn = localController[key as keyof typeof localController] as
                    ((...a: unknown[]) => unknown) | undefined;
                if (!fn) {
                    return Promise.reject(
                        new Error(`"${String(key)}" isn't available for local files yet.`),
                    );
                }
                return fn(...args);
            };
        },
    });
    return routed;
};
