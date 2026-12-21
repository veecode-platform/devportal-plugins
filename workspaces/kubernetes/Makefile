#
# Makefile for kubernetes workspace
# - Handles kubernetes-backend-module-getsecret and kubernetes-module-veecode-auth
# - Supports both static and dynamic plugin builds
#

VERSION ?= 1.2.0

# Cross-platform sed in-place
SED_INPLACE := $(shell if [ "$$(uname)" = "Darwin" ]; then echo "sed -i ''"; else echo "sed -i"; fi)

# Plugin directories
PLUGIN_DIR = plugins/kubernetes-backend-module-getsecret

AUTH_DIR = plugins/kubernetes-module-veecode-auth

ALL_PLUGIN_DIRS = $(PLUGIN_DIR) $(AUTH_DIR)

.PHONY: help build build-dynamic pack pack-dynamic \
	set-version clean clean-dynamic

help:
	@echo "Kubernetes Workspace Makefile"
	@echo "=============================="
	@echo ""
	@echo "Build Commands:"
	@echo "  make build               - Build all static plugins"
	@echo "  make build-dynamic       - Build all dynamic plugins"
	@echo ""
	@echo "Package Commands:"
	@echo "  make pack                - Pack all static plugins to .tgz"
	@echo "  make pack-dynamic        - Pack all dynamic plugins to .tgz"
	@echo ""
	@echo "Utility Commands:"
	@echo "  make set-version VERSION=x.y.z - Set version for all packages"
	@echo "  make clean               - Full clean (node_modules, dist, logs, .tgz)"
	@echo "  make clean-dynamic       - Clean only dist-dynamic directories"

# Set version for kubernetes package
# Usage: make set-version VERSION=0.2.0
set-version:
	@echo "Setting kubernetes package to version $(VERSION)..."
	@$(SED_INPLACE) 's/"version": "[^"]*"/"version": "$(VERSION)"/' $(PLUGIN_DIR)/package.json
	@echo "Package updated to version $(VERSION)"
	@yarn install

# Build all static plugins
build:
	yarn install && yarn tsc && yarn build:all

# Build all dynamic plugins
build-dynamic: build
	cd $(PLUGIN_DIR) && YARN_ENABLE_IMMUTABLE_INSTALLS=false npx @red-hat-developer-hub/cli@1.11.2 plugin export --embed-package @backstage/plugin-kubernetes-backend
	cd $(AUTH_DIR) && YARN_ENABLE_IMMUTABLE_INSTALLS=false npx @red-hat-developer-hub/cli@1.11.2 plugin export

# Pack all static plugins
pack:
	for d in $(ALL_PLUGIN_DIRS); do (cd $$d && npm pack); done

# Pack all dynamic plugins
pack-dynamic:
	for d in $(ALL_PLUGIN_DIRS); do (cd $$d/dist-dynamic && npm pack); done

# Full clean
clean:
	@echo "Cleaning kubernetes workspace..."
	yarn clean || true
	rm -rf node_modules
	rm -rf packages/*/node_modules
	rm -rf plugins/*/node_modules
	rm -rf dist-types
	rm -rf plugins/*/dist
	rm -rf plugins/*/dist-dynamic
	rm -rf plugins/*/*.tgz
	rm -rf packages/*/dist
	find . -name "*.log" -type f -delete || true
	find . -name "yarn-error.log" -type f -delete || true
	find . -name "npm-debug.log*" -type f -delete || true
	find . -name ".DS_Store" -type f -delete || true
	@echo "Kubernetes workspace clean complete!"

# Clean only dist-dynamic directories
clean-dynamic:
	@echo "Cleaning kubernetes dist-dynamic directories..."
	rm -rf $(PLUGIN_DIR)/dist-dynamic $(AUTH_DIR)/dist-dynamic $(AUTH_DIR)/dist-scalprum
	@echo "Cleaned. Run build-dynamic to rebuild."
