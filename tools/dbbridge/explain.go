package main

import (
	"context"
	"crypto/rand"
	"database/sql/driver"
	"errors"
	"strings"
)

func (s *sqlSession) explain(ctx context.Context, text string, readOnly bool) (Grid, error) {
	query := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(text), ";"))
	var args []any
	if readOnly || s.engine == "oracle" || s.engine == "sqlserver" {
		var err error
		query, args, err = s.compileRead(query)
		if err != nil {
			return Grid{}, err
		}
	} else {
		// Prefix only one SELECT. A second SQL statement would execute outside EXPLAIN.
		words := strings.Fields(query)
		if len(words) == 0 || !strings.EqualFold(words[0], "select") || strings.Contains(query, ";") {
			return Grid{}, errors.New("explain requires a single SELECT statement")
		}
	}
	switch s.engine {
	case "postgresql", "mysql", "mariadb":
		return s.selectGrid(ctx, "EXPLAIN "+query, args...)
	case "sqlserver":
		// Isolate the SHOWPLAN setting from the user's persistent query session.
		conn, err := s.db.Conn(ctx)
		if err != nil {
			return Grid{}, err
		}
		defer conn.Close()
		defer conn.Raw(func(any) error { return driver.ErrBadConn })
		if _, err = conn.ExecContext(ctx, "SET SHOWPLAN_XML ON"); err != nil {
			return Grid{}, err
		}
		return selectGridOn(ctx, conn, query, args...)
	case "oracle":
		if readOnly {
			return Grid{}, errors.New("Oracle EXPLAIN PLAN writes to PLAN_TABLE and is unavailable on read-only or production profiles")
		}
		// EXPLAIN PLAN writes connection-local planning rows. Roll back the
		// dedicated transaction, without touching transactions in the editor.
		tx, err := s.db.BeginTx(ctx, nil)
		if err != nil {
			return Grid{}, err
		}
		defer tx.Rollback()
		id := rand.Text()
		if _, err = tx.ExecContext(ctx, "EXPLAIN PLAN SET STATEMENT_ID = '"+id+"' FOR "+query, args...); err != nil {
			return Grid{}, err
		}
		return selectGridOn(ctx, tx, "SELECT PLAN_TABLE_OUTPUT FROM TABLE(DBMS_XPLAN.DISPLAY('PLAN_TABLE', :1, 'TYPICAL'))", id)
	default:
		return Grid{}, errors.New("query plans are unavailable for this engine")
	}
}
