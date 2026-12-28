package kernel

import (
	"reflect"
	"testing"

	"github.com/aws/jsii-runtime-go/internal/objectstore"
)

func TestInvokeOmittedOptionalArguments(t *testing.T) {
	// None of these code paths require the kernel process.
	client := &Client{objects: objectstore.New()}

	var str *string
	var num *float64
	var obj interface{}
	method := reflect.ValueOf(func(a *string, b *float64, c interface{}) {
		str, num, obj = a, b, c
	})

	cases := []struct {
		name string
		args []interface{}
	}{
		{name: "undefined", args: []interface{}{"hello", nil, nil}},
		{name: "left out", args: []interface{}{"hello"}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			zero := 0.0
			str, num, obj = nil, &zero, "not called"

			if _, err := client.invoke(method, tc.args); err != nil {
				t.Fatalf("failed to invoke method: %v", err)
			}
			if str == nil || *str != "hello" {
				t.Errorf("expected first argument to be \"hello\", got %v", str)
			}
			if num != nil {
				t.Errorf("expected second argument to be nil, got a pointer to %v", *num)
			}
			if obj != nil {
				t.Errorf("expected third argument to be nil, got %v", obj)
			}
		})
	}
}

func TestInvokeVariadicArguments(t *testing.T) {
	// None of these code paths require the kernel process.
	client := &Client{objects: objectstore.New()}

	var str *string
	var rest []*float64
	method := reflect.ValueOf(func(a *string, b ...*float64) {
		str, rest = a, b
	})

	hello, one, two, three := "hello", 1.0, 2.0, 3.0
	cases := []struct {
		name string
		args []interface{}
		str  *string
		rest []*float64
	}{
		{name: "all left out", args: nil, str: nil, rest: []*float64{}},
		{name: "no values", args: []interface{}{"hello"}, str: &hello, rest: []*float64{}},
		{name: "one value", args: []interface{}{"hello", 1.0}, str: &hello, rest: []*float64{&one}},
		{name: "many values", args: []interface{}{"hello", 1.0, 2.0, 3.0}, str: &hello, rest: []*float64{&one, &two, &three}},
		{name: "undefined value", args: []interface{}{"hello", 1.0, nil}, str: &hello, rest: []*float64{&one, nil}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			str, rest = nil, nil

			if _, err := client.invoke(method, tc.args); err != nil {
				t.Fatalf("failed to invoke method: %v", err)
			}
			if !reflect.DeepEqual(str, tc.str) {
				t.Errorf("unexpected first argument: %v", str)
			}
			if !reflect.DeepEqual(rest, tc.rest) {
				t.Errorf("unexpected variadic arguments: %v", rest)
			}
		})
	}
}
