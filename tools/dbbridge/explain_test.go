package main

import (
	"context"
	"strings"
	"testing"
)

func TestExplainRejectsUnsafeOrUnsupportedPlansBeforeOpeningConnection(t *testing.T) {
	for _, target := range []struct {
		engine, query string
		readOnly      bool
	}{
		{"mysql", "SELECT 1; DROP TABLE t", false}, {"postgresql", "DELETE FROM t", false},
		{"postgresql", "SELECT dangerous() FROM t", true}, {"sqlserver", "SELECT 1; SET SHOWPLAN_XML OFF", false},
		{"oracle", "SELECT 1 FROM dual", true}, {"mongodb", "SELECT 1", false},
	} {
		_, err := (&sqlSession{engine: target.engine}).explain(context.Background(), target.query, target.readOnly)
		if err == nil {
			t.Fatalf("%s unexpectedly allowed %q", target.engine, target.query)
		}
		if target.engine == "oracle" && !strings.Contains(err.Error(), "read-only") {
			t.Fatal(err)
		}
	}
}
