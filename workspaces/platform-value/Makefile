PLUGIN_DIRS ?= plugins/platform-value-backend plugins/platform-value

.PHONY: build build-dynamic clean

build:
	yarn tsc:full
	yarn build:all

build-dynamic: build
	for dir in $(PLUGIN_DIRS); do \
	  (cd $$dir && YARN_ENABLE_IMMUTABLE_INSTALLS=false npx @red-hat-developer-hub/cli@1.11.2 plugin export) || exit 1; \
	done

clean:
	yarn clean
	rm -rf dist-types plugins/*/dist-dynamic
