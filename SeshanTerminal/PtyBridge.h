#ifndef PtyBridge_h
#define PtyBridge_h

#include <sys/types.h>

#ifdef __cplusplus
extern "C" {
#endif

pid_t spawn_pty(const char *cmd, int *master_fd);

#ifdef __cplusplus
}
#endif

#endif /* PtyBridge_h */
