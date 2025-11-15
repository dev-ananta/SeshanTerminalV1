#include "include/PtyBridge.h"
#include <util.h>        // macOS pty functions
#include <unistd.h>
#include <stdlib.h>
#include <stdio.h>
#include <fcntl.h>
#include <sys/ioctl.h>
#include <signal.h>
#include <string.h>

int create_pty(int *master_fd, char *slave_name, size_t name_len) {
    int slave_fd;
    if (openpty(master_fd, &slave_fd, slave_name, NULL, NULL) == -1) {
        return -1;
    }

    close(slave_fd); // we only need the master here
    return 0;
}

pid_t spawn_pty(const char *cmd, int *master_fd) {
    pid_t pid;
    int mfd, sfd;
    char slave_name[256];

    // Create a pseudo-terminal pair
    if (openpty(&mfd, &sfd, slave_name, NULL, NULL) == -1) {
        perror("openpty");
        return -1;
    }

    // Fork a child process
    pid = fork();
    if (pid == -1) {
        perror("fork");
        close(mfd);
        close(sfd);
        return -1;
    }

    if (pid == 0) {
        // Child process
        // Close the master file descriptor
        close(mfd);

        // Create a new session and process group
        setsid();

        // Make the slave the controlling terminal
        ioctl(sfd, TIOCSCTTY, NULL);

        // Redirect stdin, stdout, stderr to the slave terminal
        dup2(sfd, STDIN_FILENO);
        dup2(sfd, STDOUT_FILENO);
        dup2(sfd, STDERR_FILENO);

        if (sfd > 2) {
            close(sfd);
        }

        // Execute the command shell
        execl(cmd, cmd, NULL);
        
        // If execl returns, we had an error
        perror("execl");
        exit(1);
    } else {
        // Parent process
        close(sfd);
        *master_fd = mfd;
        return pid;
    }
}
