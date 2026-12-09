// Only the isolated RDP worker STA hosts ActiveX and its credential/certificate UI.
#define NOMINMAX
#include <windows.h>
#include <ocidl.h>
#include <wrl/client.h>
#include <algorithm>
#include <memory>
#include <cwctype>
#include <new>
#include "rdp_type_library.h"

using Microsoft::WRL::ComPtr;
using namespace MSTSCLib;

class ConnectionEvents final : public IDispatch {
    LONG refs = 1;
public:
    LONG disconnect_reason = 0;
    SIZE remote_size{};
    unsigned login_generation = 0;
    bool logged_in = false;
    bool disconnected = false;
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (iid != IID_IUnknown && iid != IID_IDispatch && iid != __uuidof(IMsTscAxEvents))
            return E_NOINTERFACE;
        *out = static_cast<IDispatch*>(this);
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refs); }
    ULONG STDMETHODCALLTYPE Release() override {
        auto n = InterlockedDecrement(&refs);
        if (!n) delete this;
        return n;
    }
    HRESULT STDMETHODCALLTYPE GetTypeInfoCount(UINT* count) override { *count = 0; return S_OK; }
    HRESULT STDMETHODCALLTYPE GetTypeInfo(UINT, LCID, ITypeInfo**) override { return E_NOTIMPL; }
    HRESULT STDMETHODCALLTYPE GetIDsOfNames(REFIID, LPOLESTR*, UINT, LCID, DISPID*) override { return DISP_E_UNKNOWNNAME; }
    HRESULT STDMETHODCALLTYPE Invoke(DISPID event, REFIID, LCID, WORD, DISPPARAMS* args,
                                     VARIANT*, EXCEPINFO*, UINT*) override {
        if (event == 3 || event == 33) // OnLoginComplete / OnAutoReconnected
            ++login_generation;
        if (event == 3) logged_in = true;
        if (event == 4) { logged_in = false; disconnected = true; }
        if (event == 4 && args && args->cArgs == 1 && args->rgvarg[0].vt == VT_I4)
            disconnect_reason = args->rgvarg[0].lVal;
        // IDispatch arguments for OnRemoteDesktopSizeChange(width, height) arrive in reverse order.
        if (event == 12 && args && args->cArgs == 2 &&
            args->rgvarg[1].vt == VT_I4 && args->rgvarg[0].vt == VT_I4)
            remote_size = {args->rgvarg[1].lVal, args->rgvarg[0].lVal};
        return S_OK;
    }
};

struct OleApartment {
    HRESULT result = OleInitialize(nullptr);
    ~OleApartment() { if (SUCCEEDED(result)) OleUninitialize(); }
};

static void repaint(HWND window) {
    RedrawWindow(window, nullptr, nullptr,
        RDW_INVALIDATE | RDW_ERASE | RDW_FRAME | RDW_ALLCHILDREN | RDW_UPDATENOW);
}

struct Desktop {
    OleApartment apartment;
    HWND host = nullptr;
    ComPtr<IMsRdpClient9> client;
    ComPtr<IMsRdpClientAdvancedSettings8> settings;
    ComPtr<IUnknown> container;
    ComPtr<ConnectionEvents> events;
    ComPtr<IConnectionPoint> connection;
    DWORD cookie = 0;
    bool started = false;
    bool painted_connection = false;
    bool visible = false;
    bool fit = true;
    SIZE requested_size{};
    UINT requested_dpi = 0;
    ULONGLONG requested_at = 0;
    unsigned request_count = 0;
    unsigned login_generation = 0;
    SIZE fitted_remote_size{};

    void fit_display() {
        if (!fit) return;
        RECT bounds{};
        if (!GetClientRect(host, &bounds) || bounds.right <= 0 || bounds.bottom <= 0) return;
        // MS-RDPEDISP requires a width divisible by two, 200..8192px on each axis.
        const LONG width = std::clamp(bounds.right, 200L, 8192L) & ~1L;
        const LONG height = std::clamp(bounds.bottom, 200L, 8192L);
        const UINT dpi = std::max(96u, GetDpiForWindow(host));
        SIZE remote = events->remote_size;
        if (remote.cx <= 0 || remote.cy <= 0) {
            if (FAILED(client->get_DesktopWidth(&remote.cx)) || FAILED(client->get_DesktopHeight(&remote.cy)) ||
                remote.cx <= 0 || remote.cy <= 0) return;
        }
        if (width != requested_size.cx || height != requested_size.cy ||
            dpi != requested_dpi || login_generation != events->login_generation) {
            requested_size = {width, height};
            requested_dpi = dpi;
            if (login_generation != events->login_generation) fitted_remote_size = {};
            login_generation = events->login_generation;
            request_count = 0;
        }
        const ULONGLONG now = GetTickCount64();
        if ((width != remote.cx || height != remote.cy) && request_count < 3 &&
            now - requested_at >= (request_count ? 2000u : 160u)) {
            // Display control is negotiated after login. Retry briefly if the channel is not ready.
            ++request_count;
            requested_at = now;
            client->UpdateSessionDisplaySettings(width, height, MulDiv(width, 254, dpi * 10),
                MulDiv(height, 254, dpi * 10), 0, std::min(500, MulDiv(dpi, 100, 96)), 100);
        }
        // A server can override the requested resolution after the control is already
        // laid out. Refresh native smart sizing when the negotiated dimensions arrive.
        // Windows then scales both axes and maps input against that same image.
        if (remote.cx != fitted_remote_size.cx || remote.cy != fitted_remote_size.cy) {
            if (remote.cx != bounds.right || remote.cy != bounds.bottom) {
                settings->put_SmartSizing(VARIANT_FALSE);
                if (FAILED(settings->put_SmartSizing(VARIANT_TRUE))) return;
            }
            fitted_remote_size = remote;
        }
    }

    void hide() {
        visible = false;
        if (host && IsWindow(host)) ShowWindow(host, SW_HIDE);
    }

    ~Desktop() {
        hide();
        if (cookie && connection) connection->Unadvise(cookie);
        if (host && IsWindow(host)) DestroyWindow(host);
    }
};

#define CHECK_HR(call) do { HRESULT result = (call); if (FAILED(result)) return result; } while (false)

extern "C" HRESULT vex_rdp_open(HWND parent, const wchar_t* host, int port, LONG clipboard, wchar_t drive, BOOL* clipboard_enabled, Desktop** out) {
    *out = nullptr;
    if (!IsWindow(parent)) return E_HANDLE;
    std::unique_ptr<Desktop> desktop(new (std::nothrow) Desktop());
    if (!desktop) return E_OUTOFMEMORY;
    CHECK_HR(desktop->apartment.result);
    // Load the ATL host shipped with Windows, never from a user-controlled search path.
    static HMODULE atl = LoadLibraryExW(L"atl.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!atl) return HRESULT_FROM_WIN32(ERROR_MOD_NOT_FOUND);
    using Attach = HRESULT (WINAPI*)(IUnknown*, HWND, IUnknown**);
    static auto attach = reinterpret_cast<Attach>(GetProcAddress(atl, "AtlAxAttachControl"));
    if (!attach) return HRESULT_FROM_WIN32(ERROR_PROC_NOT_FOUND);
    desktop->host = CreateWindowExW(WS_EX_NOPARENTNOTIFY, L"STATIC", nullptr,
        WS_CHILD | WS_CLIPCHILDREN | WS_CLIPSIBLINGS, 0, 0, 800, 600, parent, nullptr, nullptr, nullptr);
    if (!desktop->host) return HRESULT_FROM_WIN32(GetLastError());
    CHECK_HR(CoCreateInstance(__uuidof(MsRdpClient9NotSafeForScripting), nullptr,
        CLSCTX_INPROC_SERVER, IID_PPV_ARGS(desktop->client.GetAddressOf())));
    CHECK_HR(attach(desktop->client.Get(), desktop->host, desktop->container.GetAddressOf()));

    auto server = SysAllocString(host);
    if (!server) return E_OUTOFMEMORY;
    const HRESULT set_server = desktop->client->put_Server(server);
    SysFreeString(server);
    CHECK_HR(set_server);
    auto& settings = desktop->settings;
    CHECK_HR(desktop->client->get_AdvancedSettings9(settings.GetAddressOf()));
    ComPtr<IMsRdpExtendedSettings> extended;
    CHECK_HR(desktop->client.As(&extended));
    // EnableZoom lets SmartSizing enlarge a smaller remote desktop as well as shrink it.
    // Setting ZoomLevel instead would preserve the image's aspect ratio and leave bars.
    BSTR enable_zoom = SysAllocString(L"EnableZoom");
    if (!enable_zoom) return E_OUTOFMEMORY;
    VARIANT enabled{};
    enabled.vt = VT_BOOL;
    enabled.boolVal = VARIANT_TRUE;
    const HRESULT allow_upscaling = extended->put_Property(enable_zoom, &enabled);
    SysFreeString(enable_zoom);
    CHECK_HR(allow_upscaling);
    CHECK_HR(settings->put_RDPPort(port));
    if (clipboard >= 0) CHECK_HR(settings->put_RedirectClipboard(clipboard ? VARIANT_TRUE : VARIANT_FALSE));
    VARIANT_BOOL configured = VARIANT_FALSE;
    CHECK_HR(settings->get_RedirectClipboard(&configured));
    *clipboard_enabled = configured != VARIANT_FALSE;
    CHECK_HR(settings->put_AuthenticationLevel(2)); // Show the Windows server authentication warning.
    CHECK_HR(settings->put_SmartSizing(VARIANT_TRUE));
    CHECK_HR(settings->put_DisplayConnectionBar(VARIANT_FALSE));
    CHECK_HR(settings->put_GrabFocusOnConnect(VARIANT_FALSE));
    CHECK_HR(settings->put_ContainerHandledFullScreen(1));
    ComPtr<IMsRdpClientNonScriptable5> credentials;
    CHECK_HR(desktop->client.As(&credentials));
    // Never redirect subsequently attached drives. Set every drive explicitly before connecting.
    CHECK_HR(credentials->put_RedirectDynamicDrives(VARIANT_FALSE));
    CHECK_HR(settings->put_RedirectDrives(drive ? VARIANT_TRUE : VARIANT_FALSE));
    if (drive) {
        ComPtr<IMsRdpDriveCollection> collection;
        CHECK_HR(credentials->get_DriveCollection(collection.GetAddressOf()));
        CHECK_HR(collection->RescanDrives(VARIANT_FALSE));
        unsigned long count = 0;
        CHECK_HR(collection->get_DriveCount(&count));
        bool found = false;
        for (unsigned long i = 0; i < count; ++i) {
            ComPtr<IMsRdpDrive> candidate;
            CHECK_HR(collection->get_DriveByIndex(i, candidate.GetAddressOf()));
            BSTR name = nullptr;
            CHECK_HR(candidate->get_Name(&name));
            const bool selected = name && towupper(name[0]) == drive && name[1] == L':' &&
                (name[2] == L'\0' || (name[2] == L'\\' && name[3] == L'\0'));
            SysFreeString(name);
            CHECK_HR(candidate->put_RedirectionState(selected ? VARIANT_TRUE : VARIANT_FALSE));
            VARIANT_BOOL applied = VARIANT_FALSE;
            CHECK_HR(candidate->get_RedirectionState(&applied));
            if ((applied != VARIANT_FALSE) != selected) return E_ACCESSDENIED;
            found |= selected;
        }
        if (!found) return HRESULT_FROM_WIN32(ERROR_INVALID_DRIVE);
    }
    CHECK_HR(credentials->put_UIParentWindowHandle(reinterpret_cast<wireHWND>(GetAncestor(parent, GA_ROOT))));
    CHECK_HR(credentials->put_EnableCredSspSupport(VARIANT_TRUE));
    CHECK_HR(credentials->put_NegotiateSecurityLayer(VARIANT_TRUE));
    CHECK_HR(credentials->put_AllowPromptingForCredentials(VARIANT_TRUE));
    CHECK_HR(credentials->put_PromptForCredentials(VARIANT_FALSE));

    desktop->events.Attach(new (std::nothrow) ConnectionEvents());
    if (!desktop->events) return E_OUTOFMEMORY;
    ComPtr<IConnectionPointContainer> points;
    CHECK_HR(desktop->client.As(&points));
    CHECK_HR(points->FindConnectionPoint(__uuidof(IMsTscAxEvents), desktop->connection.GetAddressOf()));
    CHECK_HR(desktop->connection->Advise(desktop->events.Get(), &desktop->cookie));
    *out = desktop.release();
    return S_OK;
}

extern "C" HRESULT vex_rdp_present(Desktop* desktop, LONG x, LONG y, LONG width, LONG height, const RECT* toolbar) {
    RECT bounds;
    if (!GetClientRect(GetParent(desktop->host), &bounds)) return E_HANDLE;
    if (x < 0 || y < 0 || x >= bounds.right || y >= bounds.bottom || width <= 0 || height <= 0) {
        desktop->hide();
        return S_OK;
    }
    width = std::min(width, bounds.right - x);
    height = std::min(height, bounds.bottom - y);
    if (!SetWindowPos(desktop->host, HWND_TOP, x, y, width, height, SWP_NOACTIVATE | SWP_SHOWWINDOW))
        return HRESULT_FROM_WIN32(GetLastError());
    const auto checked = [desktop](HRESULT result) {
        if (FAILED(result)) desktop->hide();
        return result;
    };
    if (!desktop->started) {
        CHECK_HR(checked(desktop->client->put_DesktopWidth(std::clamp(width, 200L, 8192L) & ~1L)));
        CHECK_HR(checked(desktop->client->put_DesktopHeight(std::clamp(height, 200L, 8192L))));
        CHECK_HR(checked(desktop->client->Connect()));
        desktop->started = true;
    }
    desktop->visible = true;
    short state = 0;
    if (SUCCEEDED(desktop->client->get_Connected(&state)) && state == 1) desktop->fit_display();
    return S_OK;
}

extern "C" HRESULT vex_rdp_status(Desktop* desktop, short* state, LONG* reason, LONG* logged_in) {
    *reason = desktop->events->disconnect_reason;
    *logged_in = desktop->events->logged_in;
    if (!desktop->started) {
        *state = 2;
        return S_OK;
    }
    CHECK_HR(desktop->client->get_Connected(state));
    if (*state == 1 && desktop->visible) desktop->fit_display();
    if (*state == 1 && !desktop->painted_connection && desktop->visible) {
        // The client creates its output window asynchronously after Connect.
        // The shell independently owns and repaints the WebView cutout.
        repaint(desktop->host);
        desktop->painted_connection = true;
    }
    return S_OK;
}

extern "C" UINT vex_rdp_error_description(Desktop* desktop, LONG reason, wchar_t* buffer, UINT capacity) {
    if (!reason || !capacity) return 0;
    ExtendedDisconnectReasonCode extended = {};
    desktop->client->get_ExtendedDisconnectReason(&extended);
    BSTR message = nullptr;
    const HRESULT result = desktop->client->GetErrorDescription(reason, extended, &message);
    const UINT length = SUCCEEDED(result) ? std::min(capacity, SysStringLen(message)) : 0;
    if (length) std::copy_n(message, length, buffer);
    SysFreeString(message);
    return length;
}

extern "C" void vex_rdp_hide(Desktop* desktop) { desktop->hide(); }

extern "C" HRESULT vex_rdp_control(Desktop* desktop, bool keyboard, bool fit) {
    short state = 0;
    CHECK_HR(desktop->client->get_Connected(&state));
    if (!desktop->visible || state != 1) return HRESULT_FROM_WIN32(ERROR_NOT_CONNECTED);
    if (keyboard) {
        ComPtr<IMsRdpClientNonScriptable> input;
        CHECK_HR(desktop->client.As(&input));
        // SendKeys takes WM_KEYDOWN lParams (set-1 scan code at bits 16..23).
        // Delete is extended. Release all three keys in the same atomic call.
        VARIANT_BOOL up[]{VARIANT_FALSE,VARIANT_FALSE,VARIANT_FALSE,VARIANT_TRUE,VARIANT_TRUE,VARIANT_TRUE};
        LONG keys[]{0x001D0001, 0x00380001, 0x21530001,
                    static_cast<LONG>(0xE1530001u), static_cast<LONG>(0xC0380001u), static_cast<LONG>(0xC01D0001u)};
        return input->SendKeys(_countof(keys), up, keys);
    }
    CHECK_HR(desktop->settings->put_SmartSizing(fit ? VARIANT_TRUE : VARIANT_FALSE));
    desktop->fit = fit;
    desktop->requested_size = {};
    desktop->fitted_remote_size = {};
    if (fit) desktop->fit_display();
    repaint(desktop->host);
    return S_OK;
}

// Disconnect only starts the shutdown. Destroying the child HWND before
// OnDisconnected returns can block the STA while the client needs it to finish.
extern "C" HRESULT vex_rdp_begin_close(Desktop* desktop) {
    desktop->hide();
    if (!desktop->started || desktop->events->disconnected) return S_OK;
    short state = 0;
    CHECK_HR(desktop->client->get_Connected(&state));
    if (state == 0) {
        desktop->events->disconnected = true;
        return S_OK;
    }
    return desktop->client->Disconnect();
}

extern "C" BOOL vex_rdp_disconnected(Desktop* desktop) {
    return !desktop->started || desktop->events->disconnected;
}

extern "C" void vex_rdp_close(Desktop* desktop) { delete desktop; }
