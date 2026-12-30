package main

import (
	"bytes"
	"compress/gzip"
	"testing"
)

func TestBoundedGzip(t *testing.T) {
	for _, n := range []int{500, 3000000} {
		var b bytes.Buffer
		w := gzip.NewWriter(&b)
		w.Write(make([]byte, n))
		w.Close()
		raw, size := sizes(&b)
		if n == 500 && (size != n || raw == 0) || n > 500 && (raw != 0 || size != 0) {
			t.Fatal(raw, size)
		}
	}
}
