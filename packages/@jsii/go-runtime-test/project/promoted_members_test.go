package tests

import (
	"testing"

	"github.com/aws/jsii-runtime-go"
	calc "github.com/aws/jsii/jsii-calc/go/jsiicalc/v3"
	"github.com/aws/jsii/jsii-calc/go/scopejsiicalclib"
	"github.com/stretchr/testify/require"
)

// Add declares only Value and ToString. Everything else is inherited from
// BinaryOperation (same package) and from Operation, NumericValue and Base
// (other modules), and reaches the Add proxy through embedded base types.

func TestPromotedMembers_inheritedMembersResolveToTheSameObject(t *testing.T) {
	require := require.New(t)

	add := calc.NewAdd(scopejsiicalclib.NewNumber(jsii.Number(3)), scopejsiicalclib.NewNumber(jsii.Number(4)))

	// Declared on Add
	require.Equal(float64(7), *add.Value())
	// Inherited from BinaryOperation (same package)
	require.Equal(float64(3), *add.Lhs().Value())
	require.Equal(float64(4), *add.Rhs().Value())
	require.Equal("Hello, I am a binary operation. What's your name?", *add.Hello())
	// Inherited from Base (two modules away)
	require.NotNil(add.TypeName())

	// The value can be passed where any of its base types is expected
	var op scopejsiicalclib.Operation = add
	var value scopejsiicalclib.NumericValue = add
	var friendly scopejsiicalclib.IFriendly = add
	require.Equal(float64(7), *op.Value())
	require.Equal(float64(7), *value.Value())
	require.Equal("oh, Hello, I am a binary operation. What's your name?", *calc.NewPolymorphism().SayHello(friendly))

	// And it survives a round trip through the kernel
	sum := calc.NewSum()
	sum.SetParts(&[]scopejsiicalclib.NumericValue{add, add})
	require.Equal(float64(14), *sum.Value())
	back := (*sum.Parts())[0]
	require.Equal(float64(7), *back.Value())
}

type overridingAdd struct {
	calc.Add
}

func newOverridingAdd(lhs, rhs float64) *overridingAdd {
	a := &overridingAdd{}
	calc.NewAdd_Override(a, scopejsiicalclib.NewNumber(jsii.Number(lhs)), scopejsiicalclib.NewNumber(jsii.Number(rhs)))
	return a
}

// Hello is declared on BinaryOperation, so the Add proxy does not implement it
func (o *overridingAdd) Hello() *string {
	return jsii.String("Hello from Go")
}

func TestPromotedMembers_inheritedMembersCanBeOverridden(t *testing.T) {
	require := require.New(t)

	add := newOverridingAdd(1, 2)

	// The kernel calls back into the Go override
	require.Equal("oh, Hello from Go", *calc.NewPolymorphism().SayHello(add))
	// The Go override can reach the inherited implementation
	require.Equal("Hello, I am a binary operation. What's your name?", *add.Add.Hello())
	// Members that are not overridden still resolve through the embedded proxy
	require.Equal(float64(3), *add.Value())
	require.Equal(float64(1), *add.Lhs().Value())
	require.Equal(float64(2), *add.Rhs().Value())
}

// Multiply extends BinaryOperation (same package) and implements IFriendlier
// and IRandomNumberGenerator (same package). Hello reaches the Multiply proxy
// both from BinaryOperation and, one level deeper, from IFriendlier.

func TestPromotedMembers_baseClassAndInterfaces(t *testing.T) {
	require := require.New(t)

	mul := calc.NewMultiply(scopejsiicalclib.NewNumber(jsii.Number(2)), scopejsiicalclib.NewNumber(jsii.Number(3)))

	// Declared on Multiply
	require.Equal(float64(6), *mul.Value())
	require.Equal("Goodbye from Multiply!", *mul.Goodbye())
	require.Equal(float64(89), *mul.Next())
	// Inherited from BinaryOperation, also provided by IFriendlier
	require.Equal("Hello, I am a binary operation. What's your name?", *mul.Hello())
	// Inherited from Base (two modules away)
	require.NotNil(mul.TypeName())

	// The value can be passed where any of its interfaces is expected
	var friendlier calc.IFriendlier = mul
	var generator calc.IRandomNumberGenerator = mul
	require.Equal("Farewell to you too!", *friendlier.Farewell())
	require.Equal("oh, Hello, I am a binary operation. What's your name?", *calc.NewPolymorphism().SayHello(friendlier))
	numbers := calc.NewNumberGenerator(generator)
	require.Equal(float64(8900), *numbers.NextTimes100())
	require.True(*numbers.IsSameGenerator(mul))
}

func TestPromotedMembers_baseClassAndInterfacesFromKernel(t *testing.T) {
	require := require.New(t)

	calculator := calc.NewCalculator(&calc.CalculatorProps{InitialValue: jsii.Number(2)})
	calculator.Mul(jsii.Number(5))

	// The kernel created this Multiply, so its proxy comes from the proxy maker
	mul, ok := calculator.Curr().(calc.Multiply)
	require.True(ok)
	require.Equal(float64(10), *mul.Value())
	require.Equal("Hello, I am a binary operation. What's your name?", *mul.Hello())
	require.Equal(float64(89), *mul.Next())
	require.Equal(float64(2), *mul.Lhs().Value())
	require.True(*calc.NewNumberGenerator(mul).IsSameGenerator(mul))
}

// Number extends NumericValue and implements IDoublable, both from its own
// package.

func TestPromotedMembers_sameModuleBaseClassAndInterface(t *testing.T) {
	require := require.New(t)

	num := scopejsiicalclib.NewNumber(jsii.Number(4))

	// Declared on Number
	require.Equal(float64(8), *num.DoubleValue())
	// Inherited from NumericValue (same package) and Base (another module)
	require.Equal("4", *num.ToString())
	require.NotNil(num.TypeName())

	var doublable scopejsiicalclib.IDoublable = num
	require.Equal(float64(8), *doublable.DoubleValue())
}

type overridingMultiply struct {
	calc.Multiply
}

func newOverridingMultiply(lhs, rhs float64) *overridingMultiply {
	m := &overridingMultiply{}
	calc.NewMultiply_Override(m, scopejsiicalclib.NewNumber(jsii.Number(lhs)), scopejsiicalclib.NewNumber(jsii.Number(rhs)))
	return m
}

// Hello is declared on BinaryOperation and IFriendly
func (o *overridingMultiply) Hello() *string {
	return jsii.String("Hello from Go")
}

// Next is declared on Multiply and IRandomNumberGenerator
func (o *overridingMultiply) Next() *float64 {
	return jsii.Number(7)
}

func TestPromotedMembers_baseClassAndInterfacesCanBeOverridden(t *testing.T) {
	require := require.New(t)

	mul := newOverridingMultiply(2, 3)

	// The kernel calls back into the Go overrides
	require.Equal("oh, Hello from Go", *calc.NewPolymorphism().SayHello(mul))
	require.Equal(float64(700), *calc.NewNumberGenerator(mul).NextTimes100())
	// The Go overrides can reach the inherited implementations
	require.Equal("Hello, I am a binary operation. What's your name?", *mul.Multiply.Hello())
	require.Equal(float64(89), *mul.Multiply.Next())
	// Members that are not overridden still resolve through the embedded proxy
	require.Equal(float64(6), *mul.Value())
	require.Equal("Goodbye from Multiply!", *mul.Goodbye())
}

func TestPromotedMembers_inheritedMembersKeepRuntimeTypeChecks(t *testing.T) {
	calculator := calc.NewCalculator(&calc.CalculatorProps{})

	// SetCurr is declared on Calculator, which validates it itself
	func() {
		defer expectPanic(t, "parameter val is required, but nil was provided")
		calculator.SetCurr(nil)
	}()

	// SetDecorationPrefixes is inherited from CompositeOperation, in another
	// package. The base proxy that implements it also validates it.
	func() {
		defer expectPanic(t, "parameter val is required, but nil was provided")
		calculator.SetDecorationPrefixes(nil)
	}()
}
