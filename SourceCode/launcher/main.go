package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"unsafe"
)

//go:embed app.zip
var bundle []byte

var user32 = syscall.NewLazyDLL("user32.dll")

func message(text string) {
	title, _ := syscall.UTF16PtrFromString("余白博客")
	body, _ := syscall.UTF16PtrFromString(text)
	user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(body)), uintptr(unsafe.Pointer(title)), 0x10010)
}

func run(args []string) error {
	key, _, _ := user32.NewProc("GetAsyncKeyState").Call(0x11) // Ctrl + open
	if key&0x8000 != 0 && !slices.Contains(args, "--select") {
		args = append(args, "--select")
	}
	content, err := zip.NewReader(bytes.NewReader(bundle), int64(len(bundle)))
	if err != nil {
		return err
	}
	work, err := os.MkdirTemp("", "Yubai-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(work)
	if err = os.CopyFS(work, content); err != nil {
		return err
	}

	cmd := exec.Command(filepath.Join(work, "runtime", "python.exe"),
		append([]string{"-B", "-X", "utf8", "server.py"}, args...)...)
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	cmd.Env = append(os.Environ(), "YUBAI_EXE="+exe)
	cmd.Dir = work
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: 0x08000000} // CREATE_NO_WINDOW
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err = cmd.Run(); err != nil {
		lines := strings.Split(strings.TrimSpace(stderr.String()), "\n")
		return fmt.Errorf("%v %s", err, lines[len(lines)-1])
	}
	return nil
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		text := "启动或运行失败。\n" + err.Error() + "\n\n请检查磁盘空间和目录权限。按住 Ctrl 双击可重新选择站点。"
		if slices.Contains(os.Args, "--headless") {
			fmt.Fprintln(os.Stderr, text)
		} else {
			message(text)
		}
		os.Exit(1)
	}
}
