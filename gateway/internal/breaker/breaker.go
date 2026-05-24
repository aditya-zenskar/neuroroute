package breaker

import (
	"sync"
	"time"

	"github.com/neuroroute/gateway/internal/config"
)

type State int

const (
	StateClosed   State = 0
	StateOpen     State = 1
	StateHalfOpen State = 2
)

func (s State) String() string {
	switch s {
	case StateClosed:
		return "CLOSED"
	case StateOpen:
		return "OPEN"
	case StateHalfOpen:
		return "HALF_OPEN"
	default:
		return "UNKNOWN"
	}
}

type breaker struct {
	mu               sync.Mutex
	state            State
	failures         int
	successes        int
	lastFailureTime  time.Time
	cfg              config.CircuitBreaker
	onStateChange    func(from, to State)
}

func newBreaker(cfg config.CircuitBreaker, onStateChange func(from, to State)) *breaker {
	return &breaker{cfg: cfg, onStateChange: onStateChange}
}

func (b *breaker) IsAllowed() bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	switch b.state {
	case StateClosed:
		return true
	case StateOpen:
		if time.Since(b.lastFailureTime) >= b.cfg.Timeout() {
			b.transition(StateHalfOpen)
			return true
		}
		return false
	case StateHalfOpen:
		return true
	}
	return false
}

func (b *breaker) RecordSuccess() {
	b.mu.Lock()
	defer b.mu.Unlock()
	switch b.state {
	case StateClosed:
		b.failures = 0
	case StateHalfOpen:
		b.successes++
		if b.successes >= b.cfg.SuccessThreshold {
			b.successes = 0
			b.failures = 0
			b.transition(StateClosed)
		}
	}
}

func (b *breaker) RecordFailure() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.lastFailureTime = time.Now()
	switch b.state {
	case StateClosed:
		b.failures++
		if b.failures >= b.cfg.FailureThreshold {
			b.transition(StateOpen)
		}
	case StateHalfOpen:
		b.successes = 0
		b.transition(StateOpen)
	}
}

func (b *breaker) State() State {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.state
}

func (b *breaker) transition(to State) {
	from := b.state
	b.state = to
	if b.onStateChange != nil && from != to {
		go b.onStateChange(from, to)
	}
}

// Manager manages circuit breakers for all service instances.
type Manager struct {
	mu       sync.RWMutex
	breakers map[string]*breaker
	onChange func(instanceID string, from, to State)
}

func NewManager(onChange func(instanceID string, from, to State)) *Manager {
	return &Manager{
		breakers: make(map[string]*breaker),
		onChange: onChange,
	}
}

func (m *Manager) Register(instanceID string, cfg config.CircuitBreaker) {
	m.mu.Lock()
	defer m.mu.Unlock()
	id := instanceID
	m.breakers[instanceID] = newBreaker(cfg, func(from, to State) {
		if m.onChange != nil {
			m.onChange(id, from, to)
		}
	})
}

func (m *Manager) get(instanceID string) *breaker {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.breakers[instanceID]
}

func (m *Manager) IsAllowed(instanceID string) bool {
	b := m.get(instanceID)
	if b == nil {
		return true
	}
	return b.IsAllowed()
}

func (m *Manager) RecordSuccess(instanceID string) {
	if b := m.get(instanceID); b != nil {
		b.RecordSuccess()
	}
}

func (m *Manager) RecordFailure(instanceID string) {
	if b := m.get(instanceID); b != nil {
		b.RecordFailure()
	}
}

func (m *Manager) State(instanceID string) State {
	if b := m.get(instanceID); b != nil {
		return b.State()
	}
	return StateClosed
}

func (m *Manager) StateStr(instanceID string) string {
	return m.State(instanceID).String()
}

func (m *Manager) StateInt(instanceID string) int {
	return int(m.State(instanceID))
}
