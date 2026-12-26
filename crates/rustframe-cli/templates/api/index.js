export class RustFrameError extends Error {
    code;
    details;
    constructor(code, message, details) {
        super(message);
        this.name = "RustFrameError";
        this.code = code;
        this.details = details;
    }
}
if (typeof window !== "undefined") {
    window.RustFrameError = RustFrameError;
}
export function getRustFrame() {
    if (typeof window === "undefined" || !window.RustFrame) {
        throw new RustFrameError("ipc_unavailable", "RustFrame is only available inside the RustFrame desktop runtime");
    }
    return window.RustFrame;
}
