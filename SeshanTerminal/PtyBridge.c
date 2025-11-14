#include "PtyBridge.h"
#include <util.h>        // macOS pty functions
#include <unistd.h>
#include <stdlib.h>
#include <stdio.h>
#include <fcntl.h>
#include <sys/ioctl.h>

int create_pty(int *master_fd, char *slave_name, size_t name_len) {
    int slave_fd;
    if (openpty(master_fd, &slave_fd, slave_name, NULL, NULL) == -1) {
        return -1;
    }

    close(slave_fd); // we only need the master here
    return 0;
}
