#ifndef PtyBridge_h
#define PtyBridge_h

#include <sys/types.h>

#ifdef __cplusplus
extern "C" {
#endif

pid_t spawn_pty(const char *cmd, int *master_fd);
pid_t spawn_pty_with_env(const char *cmd, int *master_fd, const char *cwd, const char *env_vars);

#ifdef __cplusplus
}
#endif

#endif /* PtyBridge_h */
