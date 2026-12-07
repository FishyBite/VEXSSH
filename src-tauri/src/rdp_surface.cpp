// Only the shell STA changes the workspace WebView region or its RDP placeholders.
#define NOMINMAX
#include <windows.h>
#include <algorithm>
#include <memory>
#include <new>

struct Surface;
static thread_local Surface* presented = nullptr;

static void repaint(HWND window) {
    RedrawWindow(window, nullptr, nullptr,
        RDW_INVALIDATE | RDW_ERASE | RDW_FRAME | RDW_ALLCHILDREN);
}

struct Surface {
    HWND host = nullptr;
    HWND webview = nullptr;
    RECT cutout{};
    RECT webview_bounds{};
    RECT toolbar_cutout{};
    void restore_webview() {
        if (presented != this) return;
        presented = nullptr;
        if (IsWindow(webview)) {
            SetWindowRgn(webview, nullptr, TRUE);
            repaint(webview);
        }
        webview = nullptr;
    }

    void hide() {
        if (host && IsWindow(host)) ShowWindow(host, SW_HIDE);
        restore_webview();
    }

    HRESULT show(const RECT* toolbar) {
        const HWND parent = GetParent(host);
        // WebView2 can composite over a sibling that is above it in HWND z-order.
        // Give the webview a true cutout so the native desktop remains visible and clickable.
        const HWND sibling = FindWindowExW(parent, nullptr, L"WRY_WEBVIEW", nullptr);
        if (!sibling) return S_OK; // A standalone native host has no overlapping webview.
        RECT full{}, frame{}, controls{};
        if (!GetClientRect(sibling, &full) || !GetClientRect(host, &frame)) return E_HANDLE;
        RECT hole = frame;
        MapWindowPoints(host, sibling, reinterpret_cast<POINT*>(&hole), 2);
        if (toolbar) {
            RECT local = *toolbar;
            MapWindowPoints(parent, host, reinterpret_cast<POINT*>(&local), 2);
            IntersectRect(&controls, &frame, &local);
        }
        if (presented == this && sibling == webview &&
            EqualRect(&cutout, &hole) && EqualRect(&webview_bounds, &full) &&
            EqualRect(&toolbar_cutout, &controls)) return S_OK;

        HRGN area = CreateRectRgnIndirect(&full);
        HRGN viewport = CreateRectRgnIndirect(&frame);
        const bool has_toolbar = !IsRectEmpty(&controls);
        HRGN bar = has_toolbar ? CreateRectRgnIndirect(&controls) : nullptr;
        const bool combined = area && viewport &&
            (!has_toolbar || (bar && CombineRgn(viewport, viewport, bar, RGN_DIFF) != ERROR)) &&
            OffsetRgn(viewport, hole.left, hole.top) != ERROR &&
            CombineRgn(area, area, viewport, RGN_DIFF) != ERROR &&
            OffsetRgn(viewport, -hole.left, -hole.top) != ERROR;
        if (bar) DeleteObject(bar);
        if (!combined) {
            if (viewport) DeleteObject(viewport);
            if (area) DeleteObject(area);
            return E_OUTOFMEMORY;
        }
        if (presented && presented != this) presented->hide();
        if (has_toolbar || !IsRectEmpty(&toolbar_cutout)) {
            if (!SetWindowRgn(host, has_toolbar ? viewport : nullptr, TRUE)) {
                DeleteObject(area);
                DeleteObject(viewport);
                return E_FAIL;
            }
            if (has_toolbar) viewport = nullptr; // Windows owns the region.
            toolbar_cutout = controls;
        }
        if (viewport) DeleteObject(viewport);
        if (!SetWindowRgn(sibling, area, TRUE)) {
            DeleteObject(area);
            return E_FAIL;
        }
        // Windows takes ownership of the region after SetWindowRgn succeeds.
        presented = this;
        webview = sibling;
        cutout = hole;
        webview_bounds = full;
        repaint(parent);
        repaint(host);
        return S_OK;
    }

};

extern "C" HRESULT vex_rdp_surface_open(HWND parent, Surface** output, HWND* host) {
    *output = nullptr;
    *host = nullptr;
    if (!IsWindow(parent)) return E_HANDLE;
    auto surface = std::unique_ptr<Surface>(new(std::nothrow) Surface);
    if (!surface) return E_OUTOFMEMORY;
    surface->host = CreateWindowExW(WS_EX_NOPARENTNOTIFY, L"STATIC", nullptr,
        WS_CHILD | WS_CLIPCHILDREN | WS_CLIPSIBLINGS, 0, 0, 1, 1, parent, nullptr, nullptr, nullptr);
    if (!surface->host) return HRESULT_FROM_WIN32(GetLastError());
    *host = surface->host;
    *output = surface.release();
    return S_OK;
}

extern "C" HRESULT vex_rdp_surface_present(Surface* surface, RECT bounds, const RECT* toolbar, SIZE* size) {
    *size = {};
    RECT parent{};
    if (!GetClientRect(GetParent(surface->host), &parent)) return E_HANDLE;
    if (bounds.left < 0 || bounds.top < 0 || !IntersectRect(&bounds, &bounds, &parent)) {
        surface->hide();
        return S_OK;
    }
    if (presented && presented != surface) presented->hide();
    const LONG width = bounds.right - bounds.left, height = bounds.bottom - bounds.top;
    if (!SetWindowPos(surface->host, HWND_TOP, bounds.left, bounds.top, width, height,
            SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOCOPYBITS))
        return HRESULT_FROM_WIN32(GetLastError());
    const HRESULT shown = surface->show(toolbar);
    if (FAILED(shown)) surface->hide();
    else *size = {width, height};
    return shown;
}

extern "C" void vex_rdp_surface_hide(Surface* surface) { surface->hide(); }

extern "C" void vex_rdp_surface_close(Surface* surface) {
    // The child worker has already exited before its placeholder is destroyed.
    surface->hide();
    if (IsWindow(surface->host)) DestroyWindow(surface->host);
    delete surface;
}
