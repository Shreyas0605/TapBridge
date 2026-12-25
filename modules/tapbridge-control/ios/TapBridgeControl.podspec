Pod::Spec.new do |s|
  s.name           = 'TapBridgeControl'
  s.version        = '1.0.0'
  s.summary        = 'Lets a chosen helper control this device'
  s.description    = 'Accessibility control, session banner and audio routing for TapBridge'
  s.author         = 'TapBridge'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
