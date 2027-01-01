// The app's first program: gives Bloom a home folder of its own, then becomes Electron.
// Nothing of the caller's settings comes along, so no agent, git or Orca variable can point back at the real home.
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif

// build.sh sets these for a copy to try things in.
#ifndef APP_ID
#define APP_ID "blood.orca.private"
#define APP_NAME "Bloom"
#define PHONE_PORT "6769"
#endif

extern char **environ;

static const char *const KEEP[] = {"USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "SSH_AUTH_SOCK",
                                   "__CF_USER_TEXT_ENCODING", "MallocNanoZone", "BLOOM_OPEN_BEHIND",
#ifndef __APPLE__
                                   "DISPLAY", "LD_LIBRARY_PATH", "VK_DRIVER_FILES", "FONTCONFIG_FILE", "ORCA_E2E_FOREGROUND",
#endif
#ifdef TEST_COPY
                                   // Keeps a test off the person's screen; see AGENTS.md.
                                   "ORCA_BACKGROUND_LAUNCH",
#endif
                                   NULL};

static void fail(const char *what) {
    fprintf(stderr, APP_NAME " cannot start: %s\n", what);
    exit(70);
}

static char *under(const char *root, const char *name) {
    char *path;
    if (asprintf(&path, "%s/%s", root, name) < 0) fail("no memory");
    return path;
}

static void set(const char *name, const char *value) {
    if (setenv(name, value, 1) != 0) fail(name);
}

int main(int argc, char **argv) {
    char self[PATH_MAX], real[PATH_MAX];
#ifdef __APPLE__
    uint32_t size = sizeof self;
    if (_NSGetExecutablePath(self, &size) != 0) fail("its path is too long");
#else
    ssize_t n = readlink("/proc/self/exe", self, sizeof self - 1);
    if (n < 0) fail("its path is unknown");
    self[n] = 0;
#endif
    if (!realpath(self, real)) fail("its path is unknown");
    char *electron;
#ifdef __APPLE__
    // ROOT/Bloom.app/Contents/MacOS/orca-blood
    char *slash = strrchr(real, '/');
    *slash = 0;
    electron = under(real, "Electron");
    for (int i = 0; i < 3; i++) *strrchr(real, '/') = 0;
#else
    *strrchr(real, '/') = 0;
    electron = under(real, "electron/electron");
#endif
    const char *root = real;

    const char *kept[sizeof KEEP / sizeof *KEEP] = {0};
    for (int i = 0; KEEP[i]; i++) {
        const char *value = getenv(KEEP[i]);
        if (value) kept[i] = strdup(value);
    }
    static char *none[] = {NULL};
    environ = none;
    for (int i = 0; KEEP[i]; i++)
        if (kept[i]) set(KEEP[i], kept[i]);

    char *home = under(root, "home"), *data = under(root, "data"), *tmp = under(root, "tmp");
    struct stat seen;
    if (stat(home, &seen) != 0 || !S_ISDIR(seen.st_mode)) fail("its own home folder is missing; build it again");
    mkdir(data, 0700);
    mkdir(tmp, 0700);

    char path[8192] = "";
    FILE *saved = fopen(under(root, "path.txt"), "r");
    if (saved) {
        if (!fgets(path, sizeof path, saved)) path[0] = 0;
        path[strcspn(path, "\r\n")] = 0;
        fclose(saved);
    }
    char *full;
    if (asprintf(&full, "%s/bin:%s", root, path[0] ? path : "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin") < 0) fail("no memory");

    set("HOME", home);
    set("PATH", full);
    set("TMPDIR", tmp);
    set("ORCA_BLOOD_COPY", root);
#ifdef TEST_COPY
    // The browsers of a test copy are made up; it never looks for the real ones.
    set("ORCA_BROWSER_DATA_HOME", home);
#endif
    set("ORCA_DEV_USER_DATA_PATH", data);
    set("ORCA_DEV_MACOS_BUNDLE_ID", APP_ID);
    set("ORCA_DEV_DOCK_TITLE", APP_NAME);
    set("ORCA_DEV_INSTANCE_LABEL", APP_NAME);
    set("ORCA_BLOOD_PHONE_PORT", PHONE_PORT);
    // login(1) would put the real home folder back in every terminal.
    set("ORCA_DISABLE_MACOS_LOGIN_SHELL", "1");
    set("ORCA_SECURITY_PROGRAM", under(root, "bin/security"));
    set("ORCA_CLI_INSTALL_PATH", under(root, "bin/orca-blood"));
    set("ORCA_TELEMETRY_DISABLED", "1");
    set("DO_NOT_TRACK", "1");
    // The agents belong to the person's own setup; the copy does not update them.
    set("DISABLE_AUTOUPDATER", "1");

    char **args = calloc((size_t)argc + 8, sizeof *args);
    if (!args) fail("no memory");
    int count = 0;
    args[count++] = electron;
    args[count++] = "--use-mock-keychain";
    args[count++] = "--password-store=basic";
#ifndef __APPLE__
    args[count++] = "--no-sandbox";
    args[count++] = "--disable-gpu";
    args[count++] = "--in-process-gpu";
#endif
    for (int i = 1; i < argc; i++) args[count++] = argv[i];
    execv(electron, args);
    fail("Electron did not start");
}
