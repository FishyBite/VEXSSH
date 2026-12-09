#define NOMINMAX
#include <windows.h>
#include <shellapi.h>
#include <tlhelp32.h>
#include <cstdint>
#include <chrono>
#include <condition_variable>
#include <cwchar>
#include <memory>
#include <mutex>
#include <new>
#include <string>
#include <thread>
#include <vector>

struct Desktop;
extern "C" HRESULT vex_rdp_open(HWND, const wchar_t*, int, LONG, wchar_t, BOOL*, Desktop**);
extern "C" HRESULT vex_rdp_control(Desktop*, bool, bool);
extern "C" HRESULT vex_rdp_present(Desktop*, LONG, LONG, LONG, LONG, const RECT*);
extern "C" HRESULT vex_rdp_status(Desktop*, short*, LONG*, LONG*);
extern "C" UINT vex_rdp_error_description(Desktop*, LONG, wchar_t*, UINT);
extern "C" void vex_rdp_hide(Desktop*);
extern "C" HRESULT vex_rdp_begin_close(Desktop*);
extern "C" BOOL vex_rdp_disconnected(Desktop*);
extern "C" void vex_rdp_close(Desktop*);

namespace {
constexpr wchar_t marker[] = L"--vexssh-rdp-worker";
constexpr DWORD version = 3;
enum class Action : DWORD { open, present, hide, status, close, secure_keys, fit, native_size };
bool is_control(Action action) {
    return action == Action::secure_keys || action == Action::fit || action == Action::native_size;
}
struct Request {
    DWORD protocol = version;
    Action action;
    UINT64 placeholder{};
    LONG port{}, width{}, height{};
    LONG clipboard = -1;
    wchar_t drive{};
    wchar_t host[256]{};
};
struct Reply {
    DWORD protocol = version;
    HRESULT result = S_OK;
    short state{};
    LONG reason{}, logged{};
    BOOL clipboard_enabled{};
    wchar_t description[320]{};
};
static_assert(sizeof(Request) < 1024 && sizeof(Reply) < 1024);

struct Handle {
    HANDLE value{};
    Handle() = default;
    explicit Handle(HANDLE h) : value(h) {}
    Handle(const Handle&) = delete;
    Handle& operator=(const Handle&) = delete;
    ~Handle() { if (value && value != INVALID_HANDLE_VALUE) CloseHandle(value); }
};
HRESULT last_error() { return HRESULT_FROM_WIN32(GetLastError()); }
struct Worker {
    Handle job, process, read, write;
    Reply last_status{version, S_OK, 2};
    Request viewport{};
    Action waiting_for = Action::open;
    bool viewport_pending = false, outstanding = false;
    bool unusable = false;
    void stop() {
        unusable = true;
        if (job.value) TerminateJobObject(job.value, ERROR_PROCESS_ABORTED);
    }
};

DWORD parent_pid() {
    Handle snapshot(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    PROCESSENTRY32W entry{sizeof(entry)};
    if (Process32FirstW(snapshot.value, &entry)) {
        do {
            if (entry.th32ProcessID == GetCurrentProcessId()) return entry.th32ParentProcessID;
        } while (Process32NextW(snapshot.value, &entry));
    }
    return 0;
}

bool same_program(HANDLE parent) {
    wchar_t parent_path[32768], self_path[32768];
    DWORD parent_len = _countof(parent_path), self_len = _countof(self_path);
    return QueryFullProcessImageNameW(parent, 0, parent_path, &parent_len)
        && QueryFullProcessImageNameW(GetCurrentProcess(), 0, self_path, &self_len)
        && CompareStringOrdinal(parent_path, parent_len, self_path, self_len, TRUE) == CSTR_EQUAL;
}

bool valid_placeholder(HWND window, DWORD owner) {
    DWORD pid{}, root_pid{};
    wchar_t name[32]{};
    const HWND root = GetAncestor(window, GA_ROOT);
    return root && root != window && GetWindowThreadProcessId(window, &pid) && pid == owner
        && GetWindowThreadProcessId(root, &root_pid) && root_pid == owner
        && (GetWindowLongPtrW(window, GWL_STYLE) & WS_CHILD)
        && GetClassNameW(window, name, _countof(name)) && _wcsicmp(name, L"STATIC") == 0;
}

bool valid_host(const wchar_t (&host)[256]) {
    const size_t len = wcsnlen_s(host, _countof(host));
    if (!len || len >= _countof(host)) return false;
    for (size_t i = 0; i < len; ++i) {
        if (host[i] <= L' ' || wcschr(L"/\\@?#", host[i])) return false;
    }
    return true;
}

void pump_messages() {
    MSG message;
    while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
    }
}

template<typename Frame>
bool receive(HANDLE input, Frame& value) {
    DWORD bytes{};
    return ReadFile(input, &value, sizeof(value), &bytes, nullptr)
        && bytes == sizeof(value) && value.protocol == version;
}

template<typename Frame>
bool transmit(HANDLE output, const Frame& value) {
    DWORD bytes{};
    return WriteFile(output, &value, sizeof(value), &bytes, nullptr) && bytes == sizeof(value);
}

// A native credential/certificate dialog can run a nested modal loop on the STA.
// A separate local-only pipe thread serves snapshots and coalesces viewport changes
// until the control returns. It never calls COM, reads credentials or touches HWNDs.
struct Mailbox {
    HANDLE changed;
    std::mutex lock;
    Reply status{version, S_OK, 2};
    Request viewport{};
    bool pending = false;
    bool closing = false;
    std::condition_variable control_done;
    Action control = Action::open;
    unsigned long long control_id = 0;
    HRESULT control_result = E_PENDING;
};

void serve_pipe(HANDLE input, HANDLE output, Mailbox& box) {
    Request request{};
    while (receive(input, request)) {
        if (request.action == Action::close) break;
        Reply reply;
        {
            std::unique_lock guard(box.lock);
            if (request.action == Action::status) {
                reply = box.status;
            } else if (is_control(request.action)) {
                box.control = request.action;
                ++box.control_id;
                box.control_result = E_PENDING;
                SetEvent(box.changed);
                if (box.control_done.wait_for(guard, std::chrono::milliseconds(1200),
                        [&] {return box.control == Action::open;})) reply.result = box.control_result;
                else {
                    box.control = Action::open;
                    reply.result = HRESULT_FROM_WIN32(ERROR_TIMEOUT);
                }
            } else if (request.action == Action::hide || (request.action == Action::present
                && request.width > 0 && request.width <= 65535 && request.height > 0 && request.height <= 65535)) {
                box.viewport = request;
                box.pending = true;
                SetEvent(box.changed);
            } else {
                break;
            }
        }
        if (!transmit(output, reply)) break;
    }
    std::lock_guard guard(box.lock);
    box.closing = true;
    SetEvent(box.changed);
}

int worker_loop(HANDLE parent) {
    Handle parent_handle(parent);
    HANDLE input = GetStdHandle(STD_INPUT_HANDLE), output = GetStdHandle(STD_OUTPUT_HANDLE);
    const DWORD pid = GetProcessId(parent);
    if (!pid || pid != parent_pid() || !same_program(parent) ||
        GetFileType(input) != FILE_TYPE_PIPE || GetFileType(output) != FILE_TYPE_PIPE) return ERROR_ACCESS_DENIED;
    if (!SetHandleInformation(parent, HANDLE_FLAG_INHERIT, 0)
        || !SetHandleInformation(input, HANDLE_FLAG_INHERIT, 0)
        || !SetHandleInformation(output, HANDLE_FLAG_INHERIT, 0)) return ERROR_ACCESS_DENIED;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    Request open{};
    if (!receive(input, open) || open.action != Action::open) return ERROR_INVALID_DATA;
    HWND surface = reinterpret_cast<HWND>(static_cast<UINT_PTR>(open.placeholder));
    if (!valid_placeholder(surface, pid) || !valid_host(open.host) || open.port < 1 || open.port > 65535)
        return ERROR_INVALID_PARAMETER;
    Handle wake(CreateEventW(nullptr, FALSE, FALSE, nullptr));
    if (!wake.value) return ERROR_NOT_ENOUGH_MEMORY;
    Desktop* desktop{};
    Reply opened;
    if (open.clipboard < -1 || open.clipboard > 1) return ERROR_INVALID_PARAMETER;
    if (open.drive && (open.drive < L'A' || open.drive > L'Z')) return ERROR_INVALID_PARAMETER;
    opened.result = vex_rdp_open(surface, open.host, open.port, open.clipboard, open.drive, &opened.clipboard_enabled, &desktop);
    if (!transmit(output, opened) || FAILED(opened.result)) return ERROR_OPEN_FAILED;

    Mailbox box{wake.value};
    std::thread pipe(serve_pipe, input, output, std::ref(box));
    HANDLE wait[]{parent, wake.value};
    ULONGLONG last_status = 0;
    bool failed = false;
    for (;;) {
        pump_messages();
        Request viewport{};
        bool changed;
        Action control;
        unsigned long long control_id;
        {
            std::lock_guard guard(box.lock);
            if (box.closing) break;
            control = box.control;
            control_id = box.control_id;
            changed = box.pending;
            if (changed) {
                viewport = box.viewport;
                box.pending = false;
            }
        }
        Reply status;
        if (is_control(control)) {
            // COM may pump messages. Keep the pipe independent of this STA while it runs.
            const HRESULT result = vex_rdp_control(desktop, control == Action::secure_keys, control == Action::fit);
            std::lock_guard guard(box.lock);
            if (box.control_id == control_id && box.control == control) {
                box.control_result = result;
                box.control = Action::open;
                box.control_done.notify_one();
            }
        }
        if (changed) {
            if (viewport.action == Action::hide) vex_rdp_hide(desktop);
            else status.result = vex_rdp_present(desktop, 0, 0, viewport.width, viewport.height, nullptr);
        }
        const auto now = GetTickCount64();
        if (!failed && (changed || now - last_status >= 150)) {
            if (SUCCEEDED(status.result))
                status.result = vex_rdp_status(desktop, &status.state, &status.reason, &status.logged);
            if (status.reason) vex_rdp_error_description(desktop, status.reason, status.description, _countof(status.description));
            failed = FAILED(status.result);
            std::lock_guard guard(box.lock);
            box.status = status;
            last_status = now;
        }
        if (MsgWaitForMultipleObjects(2, wait, FALSE, 150, QS_ALLINPUT) == WAIT_OBJECT_0) break;
    }
    // Receiving close or EOF makes the reader return before graceful control shutdown.
    // Parent termination also closes the last pipe writer and the supervising job.
    pipe.join();
    vex_rdp_begin_close(desktop);
    while (!vex_rdp_disconnected(desktop)) {
        if (MsgWaitForMultipleObjects(1, &parent, FALSE, 16, QS_ALLINPUT) == WAIT_OBJECT_0)
            return ERROR_BROKEN_PIPE;
        pump_messages();
    }
    vex_rdp_close(desktop);
    return ERROR_SUCCESS;
}

HRESULT launch(Worker& worker) {
    wchar_t exe[32768];
    DWORD len = GetModuleFileNameW(nullptr, exe, _countof(exe));
    if (!len || len >= _countof(exe)) return HRESULT_FROM_WIN32(ERROR_FILENAME_EXCED_RANGE);
    SECURITY_ATTRIBUTES inheritable{sizeof(inheritable), nullptr, TRUE};
    Handle child_read, child_write;
    if (!CreatePipe(&child_read.value, &worker.write.value, &inheritable, 4096)
        || !CreatePipe(&worker.read.value, &child_write.value, &inheritable, 4096)
        || !SetHandleInformation(worker.write.value, HANDLE_FLAG_INHERIT, 0)
        || !SetHandleInformation(worker.read.value, HANDLE_FLAG_INHERIT, 0)) return last_error();
    Handle parent(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, TRUE, GetCurrentProcessId()));
    if (!parent.value) return last_error();
    worker.job.value = CreateJobObjectW(nullptr, nullptr);
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{};
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if (!worker.job.value || !SetInformationJobObject(worker.job.value, JobObjectExtendedLimitInformation,
        &limits, sizeof(limits))) return last_error();

    SIZE_T bytes{};
    InitializeProcThreadAttributeList(nullptr, 1, 0, &bytes);
    std::vector<unsigned char> storage(bytes);
    auto attrs = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(storage.data());
    if (!InitializeProcThreadAttributeList(attrs, 1, 0, &bytes)) return last_error();
    struct Attributes { LPPROC_THREAD_ATTRIBUTE_LIST p; ~Attributes(){DeleteProcThreadAttributeList(p);} } cleanup{attrs};
    HANDLE inherit[]{child_read.value, child_write.value, parent.value};
    if (!UpdateProcThreadAttribute(attrs, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, inherit, sizeof(inherit),
        nullptr, nullptr)) return last_error();
    STARTUPINFOEXW start{};
    start.StartupInfo.cb = sizeof(start);
    start.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
    start.StartupInfo.hStdInput = child_read.value;
    start.StartupInfo.hStdOutput = child_write.value;
    start.StartupInfo.hStdError = child_write.value;
    start.lpAttributeList = attrs;
    std::wstring cmd = L"\"" + std::wstring(exe, len) + L"\" " + marker + L" " +
        std::to_wstring(reinterpret_cast<UINT_PTR>(parent.value));
    PROCESS_INFORMATION process{};
    if (!CreateProcessW(exe, cmd.data(), nullptr, nullptr, TRUE,
        CREATE_SUSPENDED | CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT, nullptr, nullptr, &start.StartupInfo,
        &process)) return last_error();
    worker.process.value = process.hProcess;
    Handle thread(process.hThread);
    if (!AssignProcessToJobObject(worker.job.value, process.hProcess)
        || ResumeThread(thread.value) == static_cast<DWORD>(-1)) {
        const HRESULT error = last_error();
        TerminateProcess(process.hProcess, ERROR_PROCESS_ABORTED);
        return error;
    }
    return S_OK;
}

// Rust serializes exchanges per tab on its blocking pool. Retain an outstanding
// response across a soft deadline so a slow process cannot corrupt framing or
// turn an otherwise healthy certificate prompt into a failed connection.
HRESULT exchange(Worker& worker, const Request& request, Reply& result, DWORD timeout) {
    if (worker.unusable) return HRESULT_FROM_WIN32(ERROR_BROKEN_PIPE);
    bool open = request.action == Action::open;
    bool status = request.action == Action::status;
    bool control = is_control(request.action);
    bool sent_control = false;
    if (request.action == Action::present || request.action == Action::hide) {
        worker.viewport = request;
        worker.viewport_pending = true;
    }
    const ULONGLONG deadline = GetTickCount64() + timeout;
    for (;;) {
        if (!worker.outstanding) {
            Request next = request;
            if (open) open = false;
            else if (control) {
                control = false;
                sent_control = true;
            }
            else if (worker.viewport_pending) {
                next = worker.viewport;
                worker.viewport_pending = false;
            } else if (status) {
                next.action = Action::status;
                status = false;
            } else {
                result = worker.last_status;
                return request.action == Action::status ? result.result : S_OK;
            }
            if (!transmit(worker.write.value, next)) break;
            worker.waiting_for = next.action;
            worker.outstanding = true;
        }
        DWORD available{};
        if (!PeekNamedPipe(worker.read.value, nullptr, 0, nullptr, &available, nullptr)) break;
        if (available >= sizeof(Reply)) {
            Reply reply;
            if (!receive(worker.read.value, reply)) break;
            worker.outstanding = false;
            if (worker.waiting_for == Action::status) {
                worker.last_status = reply;
                status = false;
            }
            if (worker.waiting_for == Action::open) { result = reply; return result.result; }
            if (is_control(worker.waiting_for)) {
                if (sent_control) { result = reply; return result.result; }
                continue;
            }
            if (FAILED(reply.result)) { result = reply; return result.result; }
            continue;
        }
        if (WaitForSingleObject(worker.process.value, 0) != WAIT_TIMEOUT) break;
        if (GetTickCount64() >= deadline) {
            if (request.action == Action::open) {
                worker.stop();
                return HRESULT_FROM_WIN32(ERROR_TIMEOUT);
            }
            if (is_control(request.action)) return HRESULT_FROM_WIN32(ERROR_TIMEOUT);
            result = worker.last_status;
            return S_FALSE;
        }
        WaitForSingleObject(worker.process.value, 8);
    }
    worker.stop();
    return HRESULT_FROM_WIN32(ERROR_BROKEN_PIPE);
}
} // namespace

extern "C" int vex_rdp_worker_main_if_requested() {
    int argc{};
    wchar_t** argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    if (!argv) return -1;
    bool requested = argc >= 2 && wcscmp(argv[1], marker) == 0;
    UINT_PTR raw{};
    if (requested && argc == 3 && argv[2][0] >= L'1' && argv[2][0] <= L'9') {
        wchar_t* end{};
        unsigned long long value = wcstoull(argv[2], &end, 10);
        if (!*end && value <= UINTPTR_MAX) raw = static_cast<UINT_PTR>(value);
    }
    LocalFree(argv);
    if (!requested) return -1;
    return raw ? worker_loop(reinterpret_cast<HANDLE>(raw)) : ERROR_INVALID_PARAMETER;
}

extern "C" HRESULT vex_rdp_worker_open(HWND surface, const wchar_t* host, int port, LONG clipboard, wchar_t drive, BOOL* enabled, void** out) {
    if (!out || !enabled) return E_POINTER;
    *out = nullptr;
    Request request{version, Action::open};
    if (!valid_placeholder(surface, GetCurrentProcessId()) || !host || wcslen(host) >= _countof(request.host)
        || port < 1 || port > 65535) return E_INVALIDARG;
    wcscpy_s(request.host, host);
    if (!valid_host(request.host)) return E_INVALIDARG;
    request.placeholder = reinterpret_cast<UINT_PTR>(surface);
    request.port = port;
    request.clipboard = clipboard;
    request.drive = drive;
    try {
        auto worker = std::make_unique<Worker>();
        HRESULT hr = launch(*worker);
        if (FAILED(hr)) return hr;
        Reply reply;
        hr = exchange(*worker, request, reply, 6000);
        if (SUCCEEDED(hr)) { *out = worker.release(); *enabled = reply.clipboard_enabled; }
        return hr;
    } catch (const std::bad_alloc&) { return E_OUTOFMEMORY; }
}

extern "C" HRESULT vex_rdp_worker_present(void* handle, LONG width, LONG height) {
    if (!handle) return E_HANDLE;
    Request request{version, Action::present};
    request.width = width;
    request.height = height;
    Reply reply;
    return exchange(*static_cast<Worker*>(handle), request, reply, 2000);
}
extern "C" HRESULT vex_rdp_worker_control(void* handle, LONG action) {
    if (!handle || action < 0 || action > 2) return E_INVALIDARG;
    Request request{version, action == 0 ? Action::secure_keys : action == 1 ? Action::fit : Action::native_size};
    Reply reply;
    return exchange(*static_cast<Worker*>(handle), request, reply, 1800);
}
extern "C" HRESULT vex_rdp_worker_hide(void* handle) {
    if (!handle) return E_HANDLE;
    Reply reply;
    return exchange(*static_cast<Worker*>(handle), Request{version, Action::hide}, reply, 1200);
}
extern "C" HRESULT vex_rdp_worker_status(void* handle, short* state, LONG* reason, LONG* logged,
    wchar_t* description, UINT capacity) {
    if (!handle || !state || !reason || !logged) return E_POINTER;
    Reply reply;
    HRESULT hr = exchange(*static_cast<Worker*>(handle), Request{version, Action::status}, reply, 1200);
    *state = reply.state;
    *reason = reply.reason;
    *logged = reply.logged;
    if (description && capacity) wcsncpy_s(description, capacity, reply.description, _TRUNCATE);
    return hr;
}
extern "C" void vex_rdp_worker_close(void* handle) {
    std::unique_ptr<Worker> worker(static_cast<Worker*>(handle));
    if (!worker) return;
    if (!worker->unusable) {
        Request request{version, Action::close};
        DWORD length{};
        if (WriteFile(worker->write.value, &request, sizeof(request), &length, nullptr)
            && length == sizeof(request) && WaitForSingleObject(worker->process.value, 2000) == WAIT_OBJECT_0) return;
    }
    worker->stop();
    WaitForSingleObject(worker->process.value, 400);
}
